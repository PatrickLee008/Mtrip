// 消费者 M07，来源 https://github.com/htetoozin/Myanmar-NRC/blob/master/nrc.sql
// 只保留各州/省对应的镇区代码。北奥卡拉帕按 2026-12-21 产品确认使用 OuKaMa。
export const NRC_TOWNSHIPS: Record<string, string[]> = {
  '1': [
    'AhGaYa', 'BaMaNa', 'DaPhaYa', 'HaPaNa', 'KaMaNa', 'KaMaTa', 'KaPaTa', 'KhaLaPha',
    'KhaPhaNa', 'LaGaNa', 'MaKaNa', 'MaKaTa', 'MaKhaBa', 'MaLaNa', 'MaMaNa', 'MaNyaNa',
    'MaSaNa', 'NaMaNa', 'PaNaDa', 'PaTaAh', 'PaWaNa', 'PhaKaNa', 'SaBaNa', 'SaDaNa',
    'SaLaNa', 'SaPaBa', 'TaNaNa', 'WaMaNa', 'YaBaYa', 'YaKaNa',
  ],
  '2': [
    'BaLaKha', 'DaMaSa', 'LaKaNa', 'MaSaNa', 'PhaSaNa', 'PhaYaSa', 'YaTaNa', 'YaThaNa',
  ],
  '3': [
    'BaAhNa', 'BaGaLa', 'BaThaSa', 'KaDaNa', 'KaKaYa', 'KaMaMa', 'KaSaKa', 'LaBaNa',
    'LaThaNa', 'MaWaTa', 'PhaAhNa', 'PhaPaNa', 'SaKaLa', 'ThaTaKa', 'ThaTaNa', 'WaLaMa',
    'YaYaTha',
  ],
  '4': [
    'HaKhaNa', 'HtaTaLa', 'KaKhaNa', 'KaPaLa', 'MaTaNa', 'MaTaPa', 'PaLaWa', 'PhaLaNa',
    'SaMaNa', 'TaTaNa', 'TaZaNa', 'YaKhaDa', 'YaZaNa',
  ],
  '5': [
    'AhTaNa', 'AhYaTa', 'BaMaNa', 'BaTaLa', 'DaHaNa', 'DaPaYa', 'HaMaLa', 'HtaKhaNa',
    'HtaPaKha', 'KaBaLa', 'KaLaHta', 'KaLaNa', 'KaLaTa', 'KaLaWa', 'KaMaNa', 'KaNaNa',
    'KaThaNa', 'KhaOuNa', 'KhaOuTa', 'KhaPaNa', 'KhaTaNa', 'LaHaNa', 'LaYaNa', 'MaKaNa',
    'MaLaNa', 'MaMaNa', 'MaPaLa', 'MaThaNa', 'MaYaNa', 'NaYaNa', 'NgaZaNa', 'PaLaNa',
    'PaLanBa', 'PaSaNa', 'PhaPaNa', 'SaKaNa', 'SaLaKa', 'SaMaYa', 'TaMaNa', 'TaSaNa',
    'WaLaNa', 'WaThaNa', 'YaBaNa', 'YaMaPa', 'YaOuNa', 'YaThaKa',
  ],
  '6': [
    'BaPaNa', 'HtaWaNa', 'KaLaAh', 'KaSaNa', 'KaThaNa', 'KaYaYa', 'KhaMaKa', 'LaLaNa',
    'MaAhNa', 'MaAhYa', 'MaMaNa', 'MaTaNa', 'NgaYaKa', 'PaKaMa', 'PaLaNa', 'PaLaTa',
    'TaNaTha', 'TaThaYa', 'ThaYaKha', 'YaPhaNa',
  ],
  '7': [
    'AhPhaNa', 'AhTaNa', 'DaOuNa', 'HtaTaPa', 'KaKaNa', 'KaPaKa', 'KaTaKha', 'KaTaTa',
    'KaWaNa', 'LaPATa', 'MaDaNa', 'MaLaNa', 'MaNyaNa', 'NaTaLa', 'NyaLaPa', 'PaKhaNa',
    'PaKhaTa', 'PaMaNa', 'PaNaKa', 'PaTaLa', 'PaTaNa', 'PaTaSa', 'PaTaTa', 'PhaMaNa',
    'TaNgaNa', 'ThaKaNa', 'ThaNaPa', 'ThaSaNa', 'ThaWaTa', 'WaMaNa', 'YaKaNa', 'YaTaNa',
    'YaTaYa', 'ZaKaNa',
  ],
  '8': [
    'AhLaNa', 'GaGaNa', 'HtaLaNa', 'KaHtaNa', 'KaMaNa', 'KhaMaNa', 'MaBaNa', 'MaHtaNa',
    'MaKaNa', 'MaLaNa', 'MaMaNa', 'MaTaNa', 'MaThaNa', 'NaMaNa', 'NgaPhaNa', 'PaKhaKa',
    'PaMaNa', 'PaPhaNa', 'SaKaNa', 'SaLaNa', 'SaMaNa', 'SaPaWa', 'SaPhaNa', 'SaTaYa',
    'TaTaKa', 'ThaYaNa', 'YaNaKha', 'YaSaKa',
  ],
  '9': [
    'AhMaYa', 'AhMaZa', 'DaKhaTha', 'KaPaTa', 'KaSaNa', 'KhAaHsa', 'KhaAhZa', 'KhaMaSa',
    'LaWaNa', 'MaHaMa', 'MaHtaLa', 'MaKaNa', 'MaKhaNa', 'MaLaNa', 'MaMaNa', 'MaNaMa',
    'MaNaTa', 'MaTaYa', 'MaThaNa', 'MaYaMa', 'MaYaTa', 'NaHtaKa', 'NgaTaYa', 'NgaZaNa',
    'NyaOuNa', 'OoTaYa', 'OuTaTha', 'PaBaNa', 'PaBaTha', 'PaKaKha', 'PaLaNa', 'PaMaNa',
    'PaOuLa', 'PaThaKa', 'SaKaNa', 'SaKaTa', 'TaKaNa', 'TaTaOu', 'TaThaNa', 'ThaPaKa',
    'ThaSaNa', 'WaTaNa', 'YaMaTha', 'ZaBaTha', 'ZaYaTha',
  ],
  '10': [
    'BaLaNa', 'KaHtaNa', 'KaKhaMa', 'KaMaYa', 'KhaSaNa', 'KhaZaNa', 'LaMaNa', 'MaDaNa',
    'MaLaMa', 'PaMaNa', 'ThaHtaNa', 'ThaPhaYa', 'YaMaNa',
  ],
  '11': [
    'AaMaNa', 'BaThaTa', 'GaMaNa', 'KaPhaNa', 'KaTaLa', 'KaTaNa', 'MaAhNa', 'MaAhTa',
    'MaOuNa', 'MaPaNa', 'MaPaTa', 'MaTaNa', 'PaNaKa', 'PaTaNa', 'SaTaNa', 'TaKaNa',
    'TaPaWa', 'ThaTaNa', 'YaBaNa', 'YaThaTa',
  ],
  '12': [
    'AaLaNa', 'AhSaNa', 'BaHaNa', 'BaTaHta', 'DaGaMa', 'DaGaNa', 'DaGaTa', 'DaGaYa',
    'DaLaNa', 'DaPaNa', 'DaSaKa', 'HtaTaPa', 'KaKaKa', 'KaKhaKa', 'KaMaNa', 'KaMaTa',
    'KaMaYa', 'KaTaNa', 'KaTaTa', 'KhaYaNa', 'LaKaNa', 'LaMaNa', 'LaMata', 'LaThaNa',
    'LaThaYa', 'MaBaNa', 'MaGaDa', 'MaGaTa', 'MaYaKa', 'OuKaMa', 'OuKaTa', 'PaBaTa',
    'PaZaDa', 'SaKaNa', 'SaKakha', 'SaKhaNa', 'TaKaNa', 'TaMaNa', 'TaTaHta', 'TaTaNa',
    'ThaGaKa', 'ThaKaTa', 'ThaKhaNa', 'ThaLaNa', 'YaKaNa', 'YaPaKa', 'YaPaTha',
  ],
  '13': [
    'AhPaNa', 'AhTaNa', 'AhTaYa', 'HaHaNa', 'HaMaNa', 'HaPaNa', 'HaPaTa', 'KaHaNa',
    'KaKhaNa', 'KaLaHta', 'KaLaNa', 'KaLaTa', 'KaMaNa', 'KaTaNa', 'KaTaTa', 'KaThaNa',
    'KhaYaHa', 'LaKaNa', 'LaKhaNa', 'LaKhaTa', 'LaLaNa', 'LaYaNa', 'MaBaNa', 'MaHtaNa',
    'MaKaNa', 'MaKhaNa', 'MaKhaTa', 'MaMaTa', 'MaNaNa', 'MaNgaNa', 'MaPHaNa', 'MaPaTa',
    'MaPhaHta', 'MaSaNa', 'MaSaTa', 'MaTaTa', 'MaYaNa', 'MaYaTa', 'NaKhaNa', 'NaKhaTa',
    'NaMaTa', 'NaPaNa', 'NaSaNa', 'NaTaYa', 'NyaYaNa', 'PaLaNa', 'PaPaKa', 'PaTaYa',
    'PaWaNa', 'PhaKhaNa', 'SaSaNa', 'TaKaNa', 'TaKhaLa', 'TaLaNa', 'TaMaNya', 'TaTaNa',
    'TaYaNa', 'ThaNaNa', 'ThaPaNa', 'YaNgaNa', 'YaNyaNa', 'YaSaNa',
  ],
  '14': [
    'AhGaPa', 'AhMaNa', 'AhMaTa', 'BaKaLa', 'DaDaYa', 'DaNaPha', 'HaKaKa', 'HaThaTa',
    'KaKaHta', 'KaKaNa', 'KaKhaNa', 'KaLaNa', 'KaNaNa', 'KaPaNa', 'LaMaNa', 'LaPaTa',
    'MaAhPa', 'MaAhaNa', 'MaMaKa', 'MaMaNa', 'NgaPaTa', 'NgaThaKha', 'NgaYaKa', 'NyaTaNa',
    'PaSaLa', 'PaTaNa', 'PaThaNa', 'PaThaYa', 'PhaPaNa', 'ThaPaNa', 'WaKhaMa', 'YaKaNa',
    'YaThaYa', 'ZaLaNa',
  ],
};
export const NRC_TYPES = ['N', 'E', 'P', 'T', 'Y', 'S'];
