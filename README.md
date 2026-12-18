# Kuz TV — güncelleme dosyaları

Kuz TV uygulaması açılışta buradaki `manifest.json` dosyasına bakar; yeni sürüm varsa
`app.js`, `style.css` ve `ui.html` dosyalarını indirip bir sonraki açılışta kullanır.
Şifre, anahtar veya kişisel bilgi bu depoda yoktur.

`devices.json`: TV / kutu modeline göre ayar listesi. `match` cihaz modelinde aranır, `set` ayarlardır
(`fx` lite, `img` small, `prev` off/mute, `buf` saniye, `txt` big, `edge` 0-3, `clr` warm/dim).
Listeyi değiştirince yeni sürüm gerekmez, cihazlar bir sonraki açılışta alır.
