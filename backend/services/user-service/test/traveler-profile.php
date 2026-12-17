<?php

declare(strict_types=1);

require __DIR__ . '/M12Bootstrap.php';

use App\Controller\App\TravelerController;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;

$controller = $container->get(TravelerController::class);
$uid = random_int(100000000, 900000000);
UserContext::set(['user_id' => $uid, 'site_id' => 991]);
Db::beginTransaction();
try {
    $input = [
        'firstName' => 'Test', 'noLastName' => 1, 'gender' => 'female',
        'birthDate' => '2020-02-29', 'nationality' => 'Myanmar',
        'nrcName' => 'Test NRC', 'idType' => 1, 'idNo' => '12/OoKaMa(N)123456',
    ];
    setRequest($input);
    $id = $controller->add()['data']['id'];
    $row = $controller->list()['data'][0];
    check($row['last_name'] === '' && $row['nrc_name'] === 'Test NRC', 'mononym and NRC name');
    check($row['id_no'] !== $input['idNo'] && str_contains($row['id_no'], '*'), 'masked identity');
    $legacy = ['id' => $id, 'firstName' => 'Legacy', 'lastName' => 'Guest', 'idType' => 1];
    setRequest($legacy);
    $controller->update();
    $edited = $controller->list()['data'][0];
    check($edited['gender'] === 'female' && $edited['birth_date'] === '2020-02-29'
        && $edited['nrc_name'] === 'Test NRC' && $edited['id_no'] === $row['id_no'], 'legacy edit preserves fields');
    foreach (['2022-02-29', '2099-12-31'] as $invalid) {
        setRequest(['birthDate' => $invalid] + $legacy);
        rejects(ErrorCode::PARAM_ERROR, fn () => $controller->update(), 'invalid birth date');
    }
    $foreign = ['idType' => 2, 'nationality' => 'Foreigner', 'issueCountry' => 'Vietnam'] + $legacy;
    setRequest($foreign);
    rejects(ErrorCode::PARAM_ERROR, fn () => $controller->update(), 'new ID required on type change');
    setRequest(['idNo' => 'AB123456'] + $foreign);
    $controller->update();
    $edited = $controller->list()['data'][0];
    check($edited['issue_country'] === 'Vietnam' && $edited['nrc_name'] === null, 'passport replaces NRC');
    setRequest(['id' => $id]);
    $controller->delete();
    check($controller->list()['data'] === [], 'removed from list');
    setRequest(['firstName' => 'Legacy', 'lastName' => 'Guest', 'idType' => 2, 'idNo' => 'AB123456']);
    check($controller->add()['code'] === 0, 'legacy add without birth date');
} finally {
    Db::rollBack();
}
