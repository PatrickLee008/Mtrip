<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;
use Hyperf\Redis\Redis;
use Mtrip\Shared\Account\AccountContact;
use Mtrip\Shared\Account\ConsumerSession;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Exception\BusinessException;

class ConsumerPasswordService
{
    public function __construct(
        private UserAuthService $auth,
        private AccountContactService $contacts,
        private EmailVerifyService $email,
        private SmsVerifyService $sms,
        private Redis $redis,
    ) {
    }

    public function recoveryAccount(int $siteId, string $email, string $mobile = ''): int
    {
        if ($email === '') {
            $user = $this->auth->findAccount($siteId, $this->auth->mobileHash($mobile));
            if ($user && (int) $user['user_status'] === 1) {
                return (int) $user['id'];
            }
        } else {
            $normalized = AccountContact::email($email);
            if ($normalized === null) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Please enter a valid email address.');
            }
            $rows = Db::table('user_info')->where('email_hash', $this->contacts->emailHash($normalized))
                ->whereIn('site_id', $this->auth->lookupSiteIds($siteId))->whereNull('deleted_at')->limit(2)->get();
            if (count($rows) === 1 && (int) $rows[0]->user_status === 1) {
                return (int) $rows[0]->id;
            }
        }
        throw new BusinessException(ErrorCode::NOT_FOUND, 'No eligible account found. Please check your contact details.');
    }

    private function account(int $id, bool $lock = false): object
    {
        $query = Db::table('user_info')->where('id', $id)->where('user_status', 1)->whereNull('deleted_at');
        $user = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $user) {
            throw new BusinessException(ErrorCode::UNAUTHORIZED);
        }
        return $user;
    }

    private function contact(object $user, string $method): string
    {
        $field = match ($method) {
            'phone' => 'mobile',
            'email' => 'email',
            default => throw new BusinessException(ErrorCode::PARAM_ERROR),
        };
        $hash = $user->{$field . '_hash'};
        $contact = $this->auth->decryptSafe((string) $user->$field);
        if (! $hash || $contact === '') {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Please choose a linked contact.');
        }
        return $contact;
    }

    // Include the originating site, current verified address and password generation at every step.
    private function emailPurpose(object $user, string $scene, int $siteId): string
    {
        return "password_{$scene}:{$siteId}:{$user->session_version}";
    }

    public function send(int $id, int $siteId, string $scene, string $method, string $ip): array
    {
        $user = $this->account($id);
        $target = $this->contact($user, $method);
        if ($method === 'phone') {
            return $this->sms->send($siteId, $target, $scene, $ip);
        }
        return $this->email->send((int) $user->site_id, $id, $target, $user->email_hash, $ip, $this->emailPurpose($user, $scene, $siteId));
    }

    public function verify(int $id, int $siteId, string $scene, string $method, string $code): array
    {
        return Db::transaction(function () use ($id, $siteId, $scene, $method, $code) {
            $user = $this->account($id, true);
            $target = $this->contact($user, $method);
            if ($method === 'phone') {
                return $this->sms->verify($siteId, $target, $scene, $code);
            }
            $purpose = $this->emailPurpose($user, $scene, $siteId);
            $this->email->verify((int) $user->site_id, $id, $user->email_hash, $code, $purpose);
            $token = bin2hex(random_bytes(24));
            $this->redis->setex('mtrip:password:email:' . $token, 600, "{$id}:{$purpose}:{$user->email_hash}");
            return ['verifyToken' => $token, 'expiresIn' => 600];
        });
    }

    public function save(int $id, int $siteId, string $scene, string $method, string $proof, string $password, string $ip, bool $native = false): void
    {
        Db::transaction(function () use ($id, $siteId, $scene, $method, $proof, $password, $ip, $native) {
            $user = $this->account($id, true);
            $session = UserContext::get();
            if ($scene === 'change') {
                ConsumerSession::assertCurrent($user, $session);
            }
            if ($method === 'password' && $scene === 'change') {
                if (! password_verify($proof, (string) $user->password)) {
                    throw new BusinessException(ErrorCode::PARAM_ERROR, 'Incorrect current password.');
                }
            } elseif ($method === 'first' && $scene === 'change') {
                if ((string) $user->password !== '') {
                    throw new BusinessException(ErrorCode::PARAM_ERROR, 'Please verify your current password or a linked contact.');
                }
            } elseif ($method === 'email') {
                $purpose = $this->emailPurpose($user, $scene, $siteId);
                $expected = "{$id}:{$purpose}:{$user->email_hash}";
                if (! $user->email_hash || ! hash_equals($expected, (string) $this->redis->get('mtrip:password:email:' . $proof))) {
                    throw new BusinessException(ErrorCode::SMS_VERIFY_REQUIRED, 'Verification has expired. Please request a new code.');
                }
            } elseif ($method === 'phone') {
                $this->sms->assertTicket($siteId, $scene, $this->contact($user, 'phone'), $proof, [$id, (int) $user->session_version]);
            } else {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Please select an available verification method.');
            }
            if (password_verify($password, (string) $user->password)) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Your new password must be different from your current password.');
            }
            UserAuthService::assertPassword($password, $native);
            Db::table('user_info')->where('id', $id)->update([
                'password' => password_hash($password, PASSWORD_BCRYPT),
                'session_version' => (int) $user->session_version + 1,
                'retained_session' => $scene === 'change' ? $session['sid'] : null,
            ]);
            // The increment also invalidates every outstanding proof from the previous generation.
            $this->auth->actionLog((int) $user->site_id, $id, 1, 'Password ' . $scene, $ip);
        });
    }
}
