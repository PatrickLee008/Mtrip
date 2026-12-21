<?php

declare(strict_types=1);

namespace App\Controller\App;

use App\Controller\AbstractController;
use App\Service\ConsumerPasswordService;
use Hyperf\Di\Annotation\Inject;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Support\Result;

class PasswordController extends AbstractController
{
    #[Inject]
    protected ConsumerPasswordService $passwords;

    public function sendRecoveryEmail(): array
    {
        $site = $this->requireSiteId();
        $id = $this->passwords->recoveryAccount($site, $this->requireStr('email'));
        return Result::success($this->passwords->send($id, $site, 'reset', 'email', $this->clientIp()));
    }

    public function verifyRecoveryEmail(): array
    {
        $site = $this->requireSiteId();
        $id = $this->passwords->recoveryAccount($site, $this->requireStr('email'));
        return Result::success($this->passwords->verify($id, $site, 'reset', 'email', $this->requireStr('code')));
    }

    public function resetPassword(): array
    {
        $site = $this->requireSiteId();
        $email = $this->strInput('email');
        $id = $this->passwords->recoveryAccount($site, $email, $email === '' ? $this->requireStr('mobile') : '');
        $this->passwords->save($id, $site, 'reset', $email === '' ? 'phone' : 'email',
            $this->requireStr('verifyToken'), $this->requireStr('password', trim: false), $this->clientIp(), $this->consumerClient()->needsLegacyPasswordHint());
        return Result::success(null);
    }

    public function sendChangeCode(): array
    {
        return Result::success($this->passwords->send(UserContext::userId(), UserContext::siteId(),
            'change', $this->requireStr('method'), $this->clientIp()));
    }

    public function verifyChangeCode(): array
    {
        return Result::success($this->passwords->verify(UserContext::userId(), UserContext::siteId(),
            'change', $this->requireStr('method'), $this->requireStr('code')));
    }

    public function changePassword(): array
    {
        $method = $this->strInput('method', 'password');
        $this->passwords->save(UserContext::userId(), UserContext::siteId(), 'change', $method,
            $method === 'password' ? $this->requireStr('oldPassword', trim: false) : $this->strInput('verifyToken'),
            $this->requireStr('newPassword', trim: false), $this->clientIp(), $this->consumerClient()->needsLegacyPasswordHint());
        return Result::success(null);
    }
}
