# Изображения игры

Оригиналы PNG хранятся в `art/originals/`. Для игры в `public/images/` подготовлены уменьшенные копии с теми же именами. Дед Мороз используется и в главном меню, поэтому его ширина составляет 384 пикселя. Ширина значков усилений — 128, бомбы и снежинки — 96, подарков — 64. Разрешение дронов зависит от их размера в бою.

- `public/images/bomb.png` и `public/images/snowflake.png` — бомба и снежинка, предоставленные автором игры.

- `public/images/coins.png` — три новогодние монеты с ёлкой, нарисованные для игры с помощью Canvas.

- `public/images/buff-*.png` — молния, щит, аптечка и магнит, предоставленные автором игры.

- `public/images/bonus-*.png` — пять значков бонусов забега, предоставленных автором игры.

- `public/images/santa.png` — изображение Деда Мороза в санях, предоставленное пользователем.
- `public/images/drone.png` — изображение FPV-дрона, предоставленное пользователем; используется в игре.
- `public/images/drone-fpv.webp` и `models/fpv-racer.glb` — резервные рендер и 3D-модель **Fpv Racer (Robots and Drones Kit)**, 3D Assets, [3DAssets.dev](https://3dassets.dev/assets/robots-and-drones-kit-fpv-racer-f1c0cf37), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Сейчас в игре не используются.
- `public/images/gift-red.png`, `gift-green.png`, `gift-blue.png`, `gift-gold.png` — четыре изображения подарков, предоставленные пользователем.

## Снайпер и Разрушитель

Оба спрайта созданы встроенным инструментом ImageGen. Образцом для [Снайпера](public/images/drone-sniper.png) послужил тяжёлый дрон, для [Разрушителя](public/images/drone-destroyer.png) — Командир. Игровые копии имеют размер 152 × 152 и 448 × 448 пикселей соответственно. Тараны используют уменьшенную модель босса.

<details>
<summary>Запросы генерации</summary>

Общая часть

> Create one production-ready square 2D arcade game sprite. Use the supplied sprite ONLY as a style and camera-angle reference. Isometric three-quarter top view, nose facing lower LEFT, back to upper right, 4 clearly separated arms with four large charcoal two-blade propellers. Bold smooth very dark contour lines, playful chunky toy proportions, clean cel shading, simple crisp graphic shapes, readable at tiny size. Single flying quadcopter only, centered and completely in frame with a slim even transparent margin. True transparent alpha, no shadow underneath, no glow outside contour, no text or numerals, no background, no frame, no motion lines, no projectiles.

Снайпер

> A nimble yellow and graphite sniper drone with a compact bright lemon-yellow sporty angular body, one extremely distinctive oversized luminous cyan telescope eye in a thick dark cylindrical lens housing projecting forward and a short aerial. Use a simple limited palette, minimalist, iconic, highly visible yellow silhouette.

Разрушитель

> A huge menacing airborne battering ram boss called Destroyer, wide heavy gunmetal black body with thick angular blazing orange armor plates, four massive rotor nacelles with orange collars, broad bulldozer-like wedge nose with striped orange and charcoal side plates, two blunt armored tusks, a fierce horizontal glowing orange visor like angry eyes. Strong clean silhouette, orange double forward chevron emblem on top. Power and weight. No guns.

</details>
