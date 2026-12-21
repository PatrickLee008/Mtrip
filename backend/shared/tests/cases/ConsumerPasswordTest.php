<?php

declare(strict_types=1);

use App\Service\{AccountContactService, ConsumerPasswordService, EmailVerifyService, SmsVerifyService, UserAuthService};
use Hyperf\DbConnection\Db;
use Hyperf\Redis\Redis;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\{ConsumerClient, RedisLock};

foreach (['UserAuthService', 'AccountContactService', 'EmailVerifyService', 'SmsVerifyService', 'ConsumerPasswordService'] as $service) {
    require_once __DIR__ . '/../../../services/user-service/app/Service/' . $service . '.php';
}
require_once __DIR__ . '/../../../services/user-service/app/Controller/AbstractController.php';
require_once __DIR__ . '/../../../services/user-service/app/Controller/App/AuthController.php';
require_once __DIR__ . '/../../../services/user-service/app/Controller/App/PasswordController.php';

// 模拟已发布请求。只替代 HTTP 输入、数据库和 Redis，密码比对、会话版本、票据校验走真实服务。
trait PasswordRequestFixture
{
    public array $body = [];
    public string $client = 'app-android';
    protected function input(string $key, mixed $default = null): mixed { return $this->body[$key] ?? $default; }
    protected function strInput(string $key, string $default = ''): string { return trim($this->input($key, $default)); }
    protected function consumerClient(): ConsumerClient { return ConsumerClient::fromHeader($this->client); }
    protected function siteId(): int { return 7; }
    protected function clientIp(): string { return '192.0.2.1'; }
}

MiniTest::add('Consumer password: 19.4.6 applies to every client, digits optional', static function (): void {
    foreach (ConsumerClient::cases() as $client) {
        $native = $client->needsLegacyPasswordHint();
        foreach (['Abcdefg!', 'Abcdef1!', 'Aa!' . str_repeat('x', 29)] as $value) {
            UserAuthService::assertPassword($value, $native);
        }
        foreach (['Abcdef12', 'Abcde1!', 'ABCDEFG!', 'abcdefg!', 'Abc def!', 'Aa!' . str_repeat('x', 30)] as $value) {
            MiniTest::assertThrows(BusinessException::class,
                static fn () => UserAuthService::assertPassword($value, $native), ErrorCode::PARAM_ERROR);
        }
    }
});

MiniTest::add('Consumer registration: only compliant passwords reach the SMS gate', static function (): void {
    $redis = new Redis();
    $config = new RegisterTestConfig();
    $lock = new RedisLock($redis);
    $auth = new UserAuthService($config, $lock);
    $sms = new class($config, $redis, $lock, $auth) extends SmsVerifyService {
        public function registerRequiresSms(int $siteId): bool { return true; }
    };
    $controller = new class($auth, $sms) extends App\Controller\App\AuthController {
        use PasswordRequestFixture;
        public function __construct(UserAuthService $auth, SmsVerifyService $sms)
        {
            $this->authService = $auth;
            $this->sms = $sms;
        }
    };
    foreach (['app-android', 'app-ios', 'app-h5', 'app-weapp'] as $type) {
        $controller->client = $type;
        foreach (['Abcdef12', 'Abcde1!', ' Abcdef1!'] as $weak) {
            $controller->body = ['mobile' => '+95912345678', 'password' => $weak];
            MiniTest::assertThrows(BusinessException::class, fn () => $controller->register(), ErrorCode::PARAM_ERROR);
        }
        foreach (['Abcdefg!', 'Abcdef1!'] as $valid) {
            $controller->body['password'] = $valid;
            MiniTest::assertThrows(BusinessException::class, fn () => $controller->register(), ErrorCode::SMS_VERIFY_REQUIRED);
        }
    }
});

MiniTest::add('Consumer password: legacy sign-in, current password, reset retry and proof expiry', static function (): void {
    $previous = Db::$tableResolver;
    $previousUser = UserContext::get();
    $table = new class {
        public object $user;
        public function where(...$args): self { return $this; }
        public function whereNull(string $column): self { return $this; }
        public function lockForUpdate(): self { return $this; }
        public function first(): object { return $this->user; }
        public function update(array $patch): void { $this->user = (object) ($patch + (array) $this->user); }
        public function insert(array $log): void {}
    };
    $redis = new Redis();
    $config = new RegisterTestConfig();
    $lock = new RedisLock($redis);
    $auth = new class($config, $lock) extends UserAuthService {
        public function profile(int $userId): array { return ['id' => $userId]; }
    };
    $sms = new SmsVerifyService($config, $redis, $lock, $auth);
    $email = new EmailVerifyService($redis, $auth);
    $contacts = new AccountContactService($auth, $sms, $email, $lock);
    $login = new class($auth) extends App\Controller\App\AuthController {
        use PasswordRequestFixture;
        public function __construct(UserAuthService $auth) { $this->authService = $auth; }
    };
    $password = new class(new ConsumerPasswordService($auth, $contacts, $email, $sms, $redis)) extends App\Controller\App\PasswordController {
        use PasswordRequestFixture;
        public function __construct(ConsumerPasswordService $service) { $this->passwords = $service; }
    };
    try {
        Db::$tableResolver = static fn (string $name) => $table;
        $mobile = '+95912345678';
        foreach (['app-android' => 'Abc123', 'app-ios' => 'Abc1234', 'app-h5' => ' Ab123 '] as $type => $old) {
            $login->client = $password->client = $type;
            $table->user = (object) [
                'id' => 71, 'site_id' => 7, 'session_version' => 1, 'user_status' => 1,
                'mobile' => Mtrip\Shared\Support\CryptoHelper::encrypt($mobile, 'test-aes-key'),
                'mobile_hash' => $auth->mobileHash($mobile), 'password' => password_hash($old, PASSWORD_BCRYPT),
            ];
            UserContext::set(['user_id' => 71, 'site_id' => 7, 'version' => 1, 'sid' => 'test-session']);
            $login->body = ['mobile' => $mobile, 'password' => $old];
            MiniTest::assertSame(0, $login->login()['code']);
            $password->body = ['method' => 'password', 'oldPassword' => $old, 'newPassword' => 'Abcdef12'];
            MiniTest::assertThrows(BusinessException::class, fn () => $password->changePassword(), ErrorCode::PARAM_ERROR);
            $password->body['newPassword'] = 'Abcdef1!';
            MiniTest::assertSame(0, $password->changePassword()['code']);
            MiniTest::assertSame(2, $table->user->session_version);
            MiniTest::assertSame('test-session', $table->user->retained_session);
            MiniTest::assertThrows(BusinessException::class, fn () => $login->login(), ErrorCode::PARAM_ERROR);
            UserContext::set([]);
            $redis->setex('mtrip:otp:ticket:reset-test', 60, json_encode([
                'siteId' => 7, 'scene' => 'reset', 'subject' => [71, 2], 'mobileHash' => $table->user->mobile_hash,
            ]));
            $password->body = ['verifyToken' => 'reset-test', 'mobile' => $mobile, 'password' => 'Abcdef12'];
            MiniTest::assertThrows(BusinessException::class, fn () => $password->resetPassword(), ErrorCode::PARAM_ERROR);
            $password->body['password'] = 'Newpass!';
            MiniTest::assertSame(0, $password->resetPassword()['code']);
            MiniTest::assertThrows(BusinessException::class, fn () => $password->resetPassword(), ErrorCode::SMS_VERIFY_REQUIRED);
            $login->body['password'] = 'Newpass!';
            MiniTest::assertSame(0, $login->login()['code']);
        }
    } finally {
        Db::$tableResolver = $previous;
        UserContext::set($previousUser);
    }
});
