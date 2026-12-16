"use strict";

(() => {
  const WIDTH = 120;
  const HEIGHT = 180;
  const sceneCache = new Map();
  const mazeCache = new WeakMap();
  const spriteCache = new WeakMap();
  const ink = "#17142a";

  function box(ctx, color, x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function random(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function tint(hex, mix, amount) {
    const color = /^#[a-f\d]{6}$/i.test(hex || "") ? hex : "#b4a2f2";
    return "#" + [1, 3, 5].map((offset) => {
      const a = parseInt(color.slice(offset, offset + 2), 16);
      const b = parseInt(mix.slice(offset, offset + 2), 16);
      return Math.round(a + (b - a) * amount).toString(16).padStart(2, "0");
    }).join("");
  }

  function raster(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"));
    return canvas;
  }

  function drawImage(ctx, image, x, y, w, h) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function sparkle(ctx, x, y, color, size = 1) {
    box(ctx, color, x - 2 * size, y, 5 * size, size);
    box(ctx, color, x, y - 2 * size, size, 5 * size);
    box(ctx, "#fff4d4", x, y, size, size);
  }

  function ribbon(ctx, colors, bottom = HEIGHT) {
    const band = bottom / colors.length;
    const roll = random(277);
    colors.forEach((color, index) => {
      const nextY = Math.round((index + 1) * band);
      box(ctx, color, 0, Math.round(index * band), WIDTH, Math.ceil(band) + 1);
      if (index === colors.length - 1) return;
      for (let x = 0; x < WIDTH; x += 2) {
        const offset = 1 + Math.floor(roll() * 4);
        box(ctx, colors[index + 1], x, nextY - offset, 1, 1);
      }
    });
  }

  function cloud(ctx, x, y, k, palette) {
    const [shade, base, highlight] = palette;
    const rows = [
      [19, 32], [16, 38], [16, 40], [10, 42], [8, 45], [4, 49],
      [2, 52], [1, 56], [0, 60], [2, 59], [7, 55], [13, 52]
    ];
    rows.forEach(([left, right], row) => {
      const color = row < 5 ? highlight : row < 9 ? base : shade;
      box(ctx, color, x + left * k, y + row * k, (right - left) * k, k);
      if (row >= 4 && row < 9) box(ctx, highlight, x + (left + 2) * k, y + row * k, (14 - row) * k, k);
    });
  }

  function ridge(ctx, bottom, baseline, color, cap, seed) {
    const roll = random(seed);
    for (let offset = -23; offset < WIDTH; offset += 36) {
      const peak = offset + Math.floor(roll() * 14) + 13;
      const height = 16 + Math.floor(roll() * 32);
      const span = 27 + Math.floor(roll() * 14);
      for (let x = offset; x < offset + span; x += 2) {
        const y = baseline - Math.round(Math.max(0, height - Math.abs(peak - x) * 2) / 2) * 2;
        box(ctx, color, x, y, 2, bottom - y);
        if (x < peak) box(ctx, cap, x, y, 2, Math.min(4, bottom - y));
      }
    }
  }

  function pixelDisc(ctx, cx, cy, radius, light, base, shade) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      const half = Math.round(Math.sqrt(radius * radius - dy * dy));
      const color = dy < -radius * .47 ? light : dy > radius * .37 ? shade : base;
      box(ctx, color, cx - half, cy + dy, half * 2 + 1, 1);
    }
  }

  function sprintScene(ctx, dark) {
    const ground = Math.round(HEIGHT * .78);
    ribbon(ctx, dark
      ? ["#231b43", "#392952", "#503361", "#735075", "#986075", "#bd7b80", "#e69c91", "#efb38d"]
      : ["#6b518e", "#8d639e", "#aa71a4", "#c783a4", "#e597a9", "#eeaab0", "#f8c3ac", "#fdd5ac"], ground);
    pixelDisc(ctx, 85, 57, 20, "#fff0b9", "#ffd6a1", "#f8a393");
    cloud(ctx, -8, 31, 1, ["#a576a7", "#d699b8", "#f9bbb8"]);
    cloud(ctx, 53, 70, 1, ["#b576a3", "#e196ac", "#ffc0af"]);
    cloud(ctx, 90, 12, 1, ["#9b6c9e", "#c990ad", "#e4a3b4"]);
    const roll = random(845);
    for (let i = 0; i < 22; i += 1) {
      const x = Math.floor(roll() * WIDTH);
      const y = Math.floor(roll() * 95);
      if (i % 6 === 0) sparkle(ctx, x, y, "#ffbfaa");
      else box(ctx, "#eaa3b0", x, y, 1, 1);
    }
    ridge(ctx, ground, 124, "#876e9b", "#c88fa8", 626);
    ridge(ctx, ground, 141, "#426477", "#7696a2", 865);
    ridge(ctx, ground, 145, "#294b55", "#5f817c", 756);
    box(ctx, "#2f293d", 0, ground, WIDTH, HEIGHT - ground);
    box(ctx, "#936652", 0, ground + 4, WIDTH, 10);
    box(ctx, "#685063", 0, ground + 14, WIDTH, 14);
    box(ctx, "#46394e", 0, ground + 28, WIDTH, 4);
    box(ctx, "#405a52", 0, ground, WIDTH, 5);
    box(ctx, "#88b685", 0, ground, WIDTH, 2);
    for (let i = 0; i < 100; i += 1) {
      const x = Math.floor(roll() * WIDTH);
      const y = ground + 5 + Math.floor(roll() * (HEIGHT - ground - 5));
      box(ctx, i % 3 === 0 ? "#c79269" : "#796075", x, y, 1 + Math.floor(roll() * 3), 1);
    }
  }

  function flapScene(ctx, dark) {
    ribbon(ctx, dark
      ? ["#191d43", "#242a60", "#2e4778", "#3d698e", "#4a92a6", "#74b5bf", "#a5d4c4"]
      : ["#266395", "#327bb0", "#449fbd", "#5bb8c4", "#7ecbd0", "#a3dfd5", "#c9ead4"]);
    pixelDisc(ctx, 88, 42, 17, "#fff9c9", "#fcebbd", "#ecbfa8");
    cloud(ctx, -12, 53, 2, ["#699eb8", "#8bc3cb", "#c4e5dd"]);
    cloud(ctx, 52, 92, 2, ["#83afb8", "#aed4d1", "#daeee2"]);
    cloud(ctx, 4, 122, 2, ["#95bbbc", "#bedbd4", "#e4f1de"]);
    cloud(ctx, 63, 146, 1, ["#a3c1bc", "#c9ded1", "#f1f3dc"]);
    ridge(ctx, HEIGHT, 190, "#4d8090", "#6badae", 23);
    ridge(ctx, HEIGHT, 198, "#39616f", "#75a0a4", 318);
    const roll = random(911);
    for (let i = 0; i < 32; i += 1) {
      const x = Math.floor(roll() * WIDTH);
      const y = Math.floor(roll() * 155);
      if (i % 7 === 0) sparkle(ctx, x, y, "#9bdfdb");
      else box(ctx, "#bfe0d7", x, y, 1, 1);
    }
  }

  function brickWall(ctx, palette) {
    const roll = random(441);
    box(ctx, palette[0], 0, 0, WIDTH, HEIGHT);
    for (let y = 1; y < HEIGHT; y += 10) {
      for (let x = (y % 20 ? 0 : -12); x < WIDTH; x += 24) {
        box(ctx, palette[1], x, y, 23, 9);
        box(ctx, palette[2], x + 2, y + 1, 19, 1);
        box(ctx, palette[0], x + 4 + Math.floor(roll() * 10), y + 5, 3, 1);
      }
    }
  }

  function arch(ctx, x, y, width, height, colors, opening) {
    const ledge = Math.round(width / 6);
    const rim = Math.max(3, Math.round(width / 10));
    for (let row = 0; row < height; row += 2) {
      const curb = Math.max(0, ledge - Math.floor(row / 3) * 2);
      const left = x + curb;
      const wide = width - curb * 2;
      box(ctx, colors[0], left, y + row, wide, 2);
      box(ctx, row % 8 === 0 ? colors[0] : colors[1], left + 1, y + row, rim, 2);
      box(ctx, colors[2], left + wide - rim, y + row, rim - 1, 2);
      if (row > rim) box(ctx, opening, left + rim, y + row, wide - 2 * rim, 2);
      if (row % 10 === 2) box(ctx, colors[2], left + 2, y + row, rim - 2, 1);
    }
  }

  function torch(ctx, x, y) {
    box(ctx, "#3b253c", x + 3, y + 8, 3, 11);
    box(ctx, "#9b5a59", x + 2, y + 8, 4, 7);
    box(ctx, "#c6416e", x, y + 3, 8, 6);
    box(ctx, "#e16d5c", x + 2, y + 1, 5, 7);
    box(ctx, "#ffb665", x + 3, y - 1, 3, 6);
    box(ctx, "#fff1ac", x + 3, y + 4, 2, 4);
    box(ctx, "#ffb665", x + 7, y - 4, 1, 1);
  }

  function steppedFloor(ctx, top, deep, shallow, rail) {
    box(ctx, deep, 0, top, WIDTH, HEIGHT - top);
    for (let row = 0; row < 6; row += 1) {
      const y = Math.round(top + (HEIGHT - top) * (row / 6) ** 1.65);
      box(ctx, shallow, 0, y, WIDTH, row > 3 ? 2 : 1);
    }
    for (let x = -28; x < WIDTH + 20; x += 11) {
      for (let y = top; y < HEIGHT; y += 2) {
        const edge = (x - WIDTH / 2) * (1 + (y - top) / (HEIGHT - top) * 2) + WIDTH / 2;
        box(ctx, rail, edge, y, 1, 2);
      }
    }
  }

  function dungeonScene(ctx) {
    brickWall(ctx, ["#201c37", "#322547", "#452f54"]);
    arch(ctx, 16, 28, 88, 112, ["#26172e", "#593754", "#ab607c"], "#21172f");
    arch(ctx, 33, 58, 54, 79, ["#362641", "#79506a", "#6c536f"], "#352448");
    arch(ctx, 46, 82, 28, 57, ["#673d62", "#9e6482", "#d598a1"], "#3a305a");
    box(ctx, "#b887ad", 54, 122, 12, 2);
    box(ctx, "#4d395c", 55, 124, 10, 12);
    steppedFloor(ctx, 136, "#332342", "#694663", "#4a3654");
    torch(ctx, 18, 76);
    torch(ctx, 96, 76);
    torch(ctx, 38, 97);
    torch(ctx, 77, 97);
    const roll = random(643);
    for (let i = 0; i < 22; i += 1) {
      box(ctx, i % 3 === 0 ? "#ed9a70" : "#845a83", Math.floor(roll() * WIDTH), 55 + Math.floor(roll() * 100), 1, 1);
    }
  }

  function battlerScene(ctx) {
    ribbon(ctx, ["#1c1932", "#292047", "#402755", "#65325d", "#8d4973", "#ac577a", "#cd7990"], 151);
    pixelDisc(ctx, 65, 58, 31, "#ffe0b2", "#f8aa95", "#e87780");
    ridge(ctx, 139, 126, "#453254", "#815778", 13);
    ridge(ctx, 153, 153, "#25243e", "#61445f", 831);
    steppedFloor(ctx, 143, "#2a233c", "#644461", "#49354d");
    const roll = random(612);
    for (let i = 0; i < 27; i += 1) {
      const x = Math.floor(roll() * WIDTH);
      const y = Math.floor(roll() * 137);
      if (i % 4 === 0) sparkle(ctx, x, y, "#f8ad9a");
      else box(ctx, "#d18aa1", x, y, 1, 1);
    }
    for (const [x, y, width] of [[37, 132, 44], [87, 60, 34]]) {
      const left = x - width / 2;
      box(ctx, "#251d3a", left + 3, y + 6, width - 6, 6);
      box(ctx, "#4e3a59", left + 1, y + 4, width - 2, 6);
      box(ctx, "#895878", left, y + 2, width, 4);
      box(ctx, "#d5838b", left + 3, y, width - 6, 2);
      box(ctx, "#ffba9b", left + 6, y, width - 18, 1);
      for (let cut = left + 4; cut < left + width - 2; cut += 7) box(ctx, "#34263e", cut, y + 7, 1, 3);
    }
  }

  const scenePainters = { sprint: sprintScene, catch: flapScene, battler: battlerScene, dungeon: dungeonScene };
  function backdrop(canvas, kind, dark = false) {
    const painter = scenePainters[kind];
    if (!painter) return;
    const key = kind + ":" + dark;
    if (!sceneCache.has(key)) sceneCache.set(key, raster(WIDTH, HEIGHT, (ctx) => painter(ctx, dark)));
    const ctx = canvas.getContext("2d");
    const image = sceneCache.get(key);
    const sourceRatio = image.width / image.height;
    const targetRatio = canvas.width / canvas.height;
    let sx = 0, sy = 0, sw = image.width, sh = image.height;
    if (targetRatio > sourceRatio) {
      sh = image.width / targetRatio;
      sy = (image.height - sh) / 2;
    } else {
      sw = image.height * targetRatio;
      sx = (image.width - sw) / 2;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  }

  function profileSprite(ctx, profile, x, y, size, { crop = false, flip = false } = {}) {
    let sprite = spriteCache.get(profile);
    if (!sprite) {
      const pixels = window.PixelArt.cleanPixels(profile.pixels, profile.kind, profile.color);
      const side = window.PixelArt.pixelSize(pixels);
      const image = document.createElement("canvas");
      window.PixelArt.draw(image, pixels, profile.kind, profile.color);
      let left = side, top = side, right = -1, bottom = -1;
      pixels.forEach((color, index) => {
        if (!color) return;
        const col = index % side, row = Math.floor(index / side);
        left = Math.min(left, col);
        top = Math.min(top, row);
        right = Math.max(right, col);
        bottom = Math.max(bottom, row);
      });
      const bounds = right < left ? [0, 0, side, side] : [left, top, right - left + 1, bottom - top + 1];
      sprite = { image, bounds };
      spriteCache.set(profile, sprite);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (flip) { ctx.translate(Math.round(x * 2 + size), 0); ctx.scale(-1, 1); }
    if (crop) {
      const [sx, sy, sw, sh] = sprite.bounds;
      const scale = size / Math.max(sw, sh);
      const dw = Math.round(sw * scale), dh = Math.round(sh * scale);
      ctx.drawImage(sprite.image, sx, sy, sw, sh, Math.round(x + (size - dw) / 2), Math.round(y + size - dh), dw, dh);
    } else drawImage(ctx, sprite.image, x, y, size, size);
    ctx.restore();
  }

  function sprintObstacle(ctx, x, ground, width, height) {
    const y = ground - height;
    box(ctx, "#38283d", x, y + 4, width, height - 4);
    box(ctx, "#38283d", x + 4, y, width - 8, 4);
    box(ctx, "#a75256", x + 4, y + 5, width - 8, height - 5);
    box(ctx, "#e08262", x + 4, y + 5, width - 12, Math.max(4, height - 12));
    box(ctx, "#f6b077", x + 8, y + 5, width - 17, 4);
    box(ctx, "#753d50", x + width - 10, y + 9, 5, height - 13);
    box(ctx, "#9d4d55", x + 7, y + Math.round(height * .49), width - 16, 3);
    box(ctx, "#ffce86", x + 8, y + 12, 4, 4);
    box(ctx, "#4a724c", x + 5, ground - 5, width - 8, 5);
    box(ctx, "#91bd74", x + width - 11, ground - 10, 4, 5);
  }

  function sprint(canvas, profile, metrics, playerY, obstacles, elapsed, dark) {
    backdrop(canvas, "sprint", dark);
    const ctx = canvas.getContext("2d");
    const { width, ground, playerX, spriteSize } = metrics;
    for (let x = -((elapsed * 170) % 44); x < width; x += 44) {
      box(ctx, "#b9c98b", x, ground + 2, 12, 3);
      box(ctx, "#936e65", x + 14, ground + 30, 17, 3);
    }
    box(ctx, "#333041", playerX + spriteSize * .2, ground - 4, spriteSize * .6, 4);
    obstacles.forEach((obstacle) => sprintObstacle(ctx, obstacle.x, ground, obstacle.width, obstacle.height));
    profileSprite(ctx, profile, playerX, playerY, spriteSize);
  }

  function pipe(ctx, x, end, height, hanging, width = 58) {
    const y = hanging ? 0 : end;
    const length = hanging ? end : height - end;
    const rim = Math.max(5, Math.round(width * .18));
    const cap = hanging ? end - rim : end;
    if (length <= rim) return;
    box(ctx, "#213b51", x, y, width, length);
    box(ctx, "#508285", x + 4, y, width - 8, length);
    box(ctx, "#79b5ad", x + 8, y, width * .24, length);
    box(ctx, "#356367", x + width * .72, y, width * .18, length);
    for (let row = y + 20; row < y + length - rim; row += 32) {
      box(ctx, "#3a6f73", x + 4, row, width - 8, 3);
      box(ctx, "#a1cdb0", x + 9, row + 3, width * .2, 2);
    }
    box(ctx, "#213b51", x - 3, cap, width + 6, rim);
    box(ctx, "#9ecfbb", x, cap + 3, width, 3);
    box(ctx, "#598f85", x + 1, cap + 6, width - 1, 3);
    box(ctx, "#d6ead0", x + 8, cap + 3, 4, 3);
  }

  function flap(canvas, profile, birdY, pipes, dark, birdX = 100, spriteSize = 52) {
    backdrop(canvas, "catch", dark);
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    pipes.forEach(({ x, top, gap, width: pipeWidth }) => {
      pipe(ctx, x, top, height, true, pipeWidth);
      pipe(ctx, x, top + gap, height, false, pipeWidth);
    });
    box(ctx, "#2c5261", 0, height - 20, width, 20);
    box(ctx, "#83b7a3", 0, height - 20, width, 4);
    for (let x = 5; x < width; x += 21) box(ctx, "#608e90", x, height - 10, 8, 3);
    profileSprite(ctx, profile, birdX, birdY, spriteSize);
  }

  function mazeField(canvas, map) {
    const width = canvas.width, height = canvas.height, rows = map.length, columns = map[0].length;
    // Pixel steps stay square inside each tile. Fractional tile sizes keep the
    // left and right tunnels flush with the canvas throughout the wrap.
    const tw = width / columns, th = height / rows;
    let cached = mazeCache.get(map);
    if (!cached || cached.width !== width || cached.height !== height) {
      cached = raster(width, height, (ctx) => {
        box(ctx, "#191730", 0, 0, width, height);
        const wall = (x, y) => map[y]?.[x] === "#";
        for (let y = 0; y < rows; y += 1) {
          for (let x = 0; x < columns; x += 1) {
            const px = Math.round(x * tw), py = Math.round(y * th);
            const w = Math.round((x + 1) * tw) - px, h = Math.round((y + 1) * th) - py;
            if (!wall(x, y)) {
              box(ctx, (x + y) % 2 ? "#23203c" : "#211e39", px, py, w, h);
              if ((x * 3 + y) % 7 === 0) box(ctx, "#333052", px + 2, py + h - 4, 3, 1);
              continue;
            }
            box(ctx, (x * 3 + y) % 5 === 0 ? "#544278" : "#4e3d72", px, py, w, h);
            box(ctx, "#625088", px + 3, py + 4, Math.max(1, w - 7), 2);
            if (!wall(x, y - 1)) {
              box(ctx, "#9476bd", px, py, w, 3);
              box(ctx, "#b79bd6", px + 3, py + 1, w - 7, 1);
            }
            if (!wall(x + 1, y)) box(ctx, "#372b59", px + w - 3, py, 3, h);
            if (!wall(x - 1, y)) box(ctx, "#79649f", px, py, 2, h);
            if (!wall(x, y + 1)) box(ctx, "#33284f", px, py + h - 4, w, 4);
            if ((x + y * 3) % 9 === 0) {
              box(ctx, "#7b68a1", px + w / 2 - 2, py + h / 2 - 2, 4, 4);
              box(ctx, "#b1a1ca", px + w / 2 - 1, py + h / 2 - 1, 2, 2);
            }
          }
        }
      });
      mazeCache.set(map, cached);
    }
    drawImage(canvas.getContext("2d"), cached, 0, 0, width, height);
    return { tw, th, columns };
  }

  function chaser(ctx, x, y, size, color, scared = false, direction = 1) {
    const unit = size / 12;
    const shade = tint(color, ink, .45);
    const light = tint(color, "#fff6ec", .45);
    const pixel = (paint, ox, oy, w, h) => box(ctx, paint, x + ox * unit, y + oy * unit, w * unit, h * unit);
    pixel(ink, 3, 0, 6, 1);
    pixel(ink, 1, 1, 10, 2);
    pixel(ink, 0, 3, 12, 7);
    pixel(ink, 1, 10, 10, 2);
    pixel(shade, 1, 4, 10, 6);
    pixel(color, 2, 2, 8, 8);
    pixel(light, 3, 1, 6, 2);
    pixel(light, 2, 3, 2, 2);
    pixel(shade, 2, 10, 3, 1);
    pixel(shade, 7, 10, 3, 1);
    pixel("#fbe8ec", 3, 4, 2, 3);
    pixel("#fbe8ec", 7, 4, 2, 3);
    pixel(ink, direction < 0 ? 3 : 4, 5, 1, 1);
    pixel(ink, direction < 0 ? 7 : 8, 5, 1, 1);
    pixel(scared ? "#fbe8ec" : shade, 5, 8, 2, 1);
  }

  function maze(canvas, map, profile, player, enemies, pellets, power, scared) {
    if (!map.length) return;
    const ctx = canvas.getContext("2d");
    const { tw, th, columns } = mazeField(canvas, map);
    const drawPellets = (points, powered) => {
      points?.forEach((key) => {
        const [x, y] = key.split(":").map(Number);
        const px = (x + .5) * tw, py = (y + .5) * th;
        if (powered) {
          box(ctx, "#b766a0", px - 5, py - 5, 11, 11);
          sparkle(ctx, px, py, "#f2a9d0", 2);
        } else if (!power?.has(key)) box(ctx, "#e5b687", px - 1, py - 1, 3, 3);
      });
    };
    drawPellets(pellets, false);
    drawPellets(power, true);
    const size = Math.min(tw, th) * .92;
    const wrapped = (entity, draw) => {
      const offsets = entity.x < 0 ? [0, columns] : entity.x > columns - 1 ? [0, -columns] : [0];
      offsets.forEach((offset) => {
        draw((entity.x + offset + .5) * tw - size / 2, (entity.y + .5) * th - size / 2);
      });
    };
    wrapped(player, (x, y) => profileSprite(ctx, profile, x, y, size, { crop: true }));
    enemies.forEach((enemy) => {
      wrapped(enemy, (x, y) => chaser(ctx, x, y, size, scared ? "#68c2e4" : enemy.color, scared, enemy.direction?.[0]));
    });
  }

  const COVER_MAZE = [
    "#################",
    "#...##.....##...#",
    "#.#....###....#.#",
    "#.####..#..####.#",
    "#.......#.......#",
    "###.###.#.###.###",
    "#...#.......#...#",
    "#.###.#####.###.#",
    "#.....#...#.....#",
    "#.#.###.#.###.#.#",
    "#.#.....#.....#.#",
    "#.###.#####.###.#",
    ".................",
    "#.###.#...#.###.#",
    "#.....#.#.#.....#",
    "###.###.#.###.###",
    "#.......#.......#",
    "#.###.#####.###.#",
    "#...#.......#...#",
    "#.#.##.###.##.#.#",
    "#.#.....#.....#.#",
    "#.###.#.#.#.###.#",
    "#.....#...#.....#",
    "#.###.#####.###.#",
    "#################"
  ];

  function poster(canvas, kind, dark) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height, unit = w / 120;
    if (kind === "pairs") {
      mazeField(canvas, COVER_MAZE);
      for (let i = 0; i < 12; i += 1) {
        box(ctx, "#e5b687", w * .15 + i * w * .063, h * .505, unit, unit);
      }
      for (const [x, y, color, size] of [
        [.11, .27, "#e8798d", 5], [.73, .39, "#7fd19b", 5], [.61, .68, "#f0a65d", 6]
      ]) {
        const px = w * x, py = h * y, dot = unit * size;
        box(ctx, "#17142a", px - dot, py - dot, dot * 2, dot * 2);
        box(ctx, color, px - dot + unit, py - dot + unit, dot * 2 - unit * 2, dot * 2 - unit * 2);
        box(ctx, "#fff0c0", px - unit, py - unit, unit * 2, unit * 2);
      }
      sparkle(ctx, w * .46, h * .41, "#fedb92", unit * 1.9);
      sparkle(ctx, w * .27, h * .67, "#fea9ca", unit * 1.5);
      // Library art shows maze scenery and collectibles only; companions and
      // chasers belong to the live game view.
      return;
    }
    backdrop(canvas, kind, dark);
    if (kind === "sprint") {
      sprintObstacle(ctx, w * .68, h * .781, w * .21, h * .17);
      sprintObstacle(ctx, w * .89, h * .78, w * .17, h * .075);
      for (let i = 0; i < 7; i += 1) box(ctx, "#f9ca9e", w * .14 + i * w * .031, h * .694 - i * unit * 1.6, i % 2 ? unit : unit * 3, unit);
      // A stepped medal and speed streaks give the sprint cover a strong focal
      // point without borrowing whichever companion happens to be selected.
      box(ctx, "#6d3e45", w * .22, h * .41, w * .08, h * .12);
      box(ctx, "#efb85e", w * .235, h * .425, w * .05, h * .075);
      box(ctx, "#fff0aa", w * .25, h * .44, w * .018, h * .025);
      box(ctx, "#bd734f", w * .225, h * .53, w * .07, h * .045);
      for (let i = 0; i < 4; i += 1) box(ctx, i % 2 ? "#a8d4cf" : "#fff1ac", w * .34 + i * w * .055, h * .5 + (i % 2) * unit * 2, w * .035, unit * 2);
      sparkle(ctx, w * .57, h * .42, "#fff1ac", unit * 1.4);
    }
    if (kind === "catch") {
      pipe(ctx, w * .7, h * .27, h, true, w * .25);
      pipe(ctx, w * .7, h * .57, h, false, w * .25);
      pipe(ctx, w * .07, h * .75, h, false, w * .22);
      cloud(ctx, -4 * unit, h * .82, unit * 1.65, ["#8db2bb", "#b9dbd5", "#e9f3df"]);
      cloud(ctx, w * .27, h * .39, unit * 1.8, ["#f3e9bf", "#d5e3de", "#9bb8c7"]);
      cloud(ctx, w * .47, h * .58, unit * 1.35, ["#f3e9bf", "#d5e3de", "#9bb8c7"]);
      for (let i = 0; i < 5; i += 1) {
        const x = w * .2 + i * w * .09;
        const y = h * (.28 + (i % 3) * .11);
        box(ctx, i % 2 ? "#fff0ad" : "#eff8e7", x, y, unit * 2, unit * 2);
      }
      sparkle(ctx, w * .55, h * .45, "#f9e7bc", unit * 1.4);
    }
    if (kind === "dungeon") {
      box(ctx, "#21182c", w * .23, h * .857, w * .36, unit * 2);
      // An open treasure chest, old stone doorway, and scattered coins make
      // the crawler cover read as an adventure before the user opens it.
      box(ctx, ink, w * .19, h * .36, w * .62, h * .47);
      box(ctx, "#44334e", w * .23, h * .4, w * .54, h * .39);
      box(ctx, "#241d35", w * .32, h * .48, w * .36, h * .31);
      box(ctx, "#a45d65", w * .29, h * .72, w * .42, h * .18);
      box(ctx, "#633b55", w * .31, h * .74, w * .38, h * .13);
      box(ctx, "#f2bd68", w * .35, h * .76, w * .3, h * .065);
      box(ctx, "#ffe39a", w * .48, h * .74, w * .045, h * .09);
      for (let i = 0; i < 5; i += 1) {
        const x = w * .18 + i * w * .16;
        box(ctx, i % 2 ? "#f4d07d" : "#ffd98e", x, h * (.63 + (i % 2) * .08), unit * 3, unit * 3);
      }
      sparkle(ctx, w * .76, h * .33, "#ffce8c", unit * 1.5);
      sparkle(ctx, w * .25, h * .48, "#bb9ff0", unit * 1.2);
    }
    if (kind === "battler") {
      // A pair of elemental crests carry the versus energy without duplicating
      // either fighter from the user's companion shelf.
      box(ctx, "rgba(25,27,50,.42)", w * .13, h * .72, w * .75, h * .045);
      box(ctx, "#7185aa", w * .13, h * .765, w * .75, unit * 2);
      for (let i = 0; i < 2; i += 1) {
        const cx = w * (i ? .72 : .28);
        const cy = h * .48;
        const color = i ? "#54d5ed" : "#f28fc1";
        for (let ring = 3; ring > 0; ring -= 1) {
          box(ctx, color, cx - w * (.08 + ring * .035), cy - h * (.045 + ring * .02), w * (.16 + ring * .07), h * (.09 + ring * .04));
        }
        box(ctx, "#202034", cx - w * .085, cy - h * .045, w * .17, h * .09);
        box(ctx, color, cx - unit * 2, cy - unit * 3, unit * 4, unit * 6);
        sparkle(ctx, cx, cy - h * .11, "#fff1ac", unit * 1.4);
      }
      // Stepped lightning marks the clash between the two element crests.
      for (let i = 0; i < 16; i += 1) {
        const x = w * .71 - i * w * .032 + (i % 4 === 1 ? unit * 2 : 0);
        const y = h * .48 + i * unit * 1.4;
        box(ctx, "#ff879d", x - unit, y - unit, unit * 7, unit * 3);
        box(ctx, "#ffe39d", x, y, unit * 6, unit * 2);
      }
      sparkle(ctx, w * .5, h * .53, "#ffcf98", unit * 2);
      sparkle(ctx, w * .63, h * .62, "#ff9cae", unit * 1.5);
    }
  }

  window.PXArcadeArt = { backdrop, flap, maze, poster, sprint };
})();
