/** Runs in the page: instead of a screen, a game is shared that nobody has the rights to. */
export function showGame(): void {
  const PIXEL = 12;
  const [WIDTH, HEIGHT] = [160, 90];
  const SKY = ['#1b1140', '#2c1657', '#4a1f6e', '#74297c', '#a8387c', '#dc5a6c', '#ff8a5c'];
  const SUN = { x: 112, y: 41, radius: 15 };

  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * PIXEL;
    canvas.height = HEIGHT * PIXEL;
    const context = canvas.getContext('2d')!;
    let time = 0;

    const fill = (color: string, x: number, y: number, width: number, height: number) => {
      context.fillStyle = color;
      const [left, top] = [Math.round(x), Math.round(y)];
      context.fillRect(left * PIXEL, top * PIXEL, width * PIXEL, height * PIXEL);
    };
    /** Between 0 and 1, the same every time. */
    const scatter = (seed: number) => {
      const value = Math.sin(seed) * 43_758.5453;
      return value - Math.floor(value);
    };

    const drawSky = () => {
      SKY.forEach((color, i) => fill(color, 0, i * 9, WIDTH, i === SKY.length - 1 ? 36 : 9));
      for (let i = 0; i < 40; i++) {
        const color = i % 3 ? '#a86aa0' : '#ffe9c9';
        fill(color, 2 + scatter(i * 13 + 1) * 155, 12 + scatter(i * 78 + 2) * 36, 1, 1);
      }
      for (let row = -SUN.radius; row < 14; row++) {
        if (row > 0 && row % 4 === 3) continue;
        const half = Math.round(Math.sqrt(SUN.radius ** 2 - row ** 2));
        fill(row < 0 ? '#ffd98a' : '#ffb86b', SUN.x - half, SUN.y + row, 2 * half, 1);
      }
    };

    const drawLand = () => {
      for (let x = 0; x < WIDTH; x++) {
        fill('#5b2470', x, 58 - 8 * Math.sin(x / 13) - 5 * Math.sin(x / 5 + 1), 1, 32);
      }
      for (let x = 0; x < WIDTH; x++) {
        fill('#35184f', x, 67 - 5 * Math.sin(x / 9 + 2) - 3 * Math.sin(x / 4), 1, 23);
      }
      for (const [x, y, width] of [
        [0, 76, WIDTH],
        [58, 56, 28],
        [98, 44, 22],
      ]) {
        fill('#1c0f2e', x, y, width, y === 76 ? 14 : 4);
        fill('#00e472', x, y, width, 2);
      }
      for (const x of [62, 70, 78]) fill('#ffd166', x, 49, 3, 4);
      for (const x of [102, 110]) fill('#fff6d8', x, 37, 3, 4);
    };

    const drawBeast = () => {
      const y = 62 - Math.abs(Math.sin(time / 12)) * 4;
      for (const x of [30, 39]) fill('#00a653', x, y, 3, 4);
      fill('#00e472', 29, y + 3, 14, 9);
      for (const x of [32, 38]) {
        fill('#ffffff', x, y + 5, 3, 3);
        fill('#111111', x + 1, y + 6, 1, 2);
      }
      fill('#5c0f1a', 34, y + 9, 6, 2);
      for (const x of [30, 38]) fill('#00a653', x, y + 12, 4, 2);
    };

    const drawScore = () => {
      for (const x of [4, 11, 18]) {
        fill('#ff5470', x, 4, 2, 1);
        fill('#ff5470', x + 3, 4, 2, 1);
        fill('#ff5470', x, 5, 5, 2);
        fill('#ff5470', x + 1, 7, 3, 1);
        fill('#ff5470', x + 2, 8, 1, 1);
      }
      context.fillStyle = '#ffe9c9';
      context.font = '700 60px Consolas, monospace';
      context.textAlign = 'right';
      context.fillText('0451 200', canvas.width - 50, 96);
    };

    const draw = () => {
      time++;
      drawSky();
      drawLand();
      drawBeast();
      drawScore();
    };
    draw();
    setInterval(draw, 33);
    return canvas.captureStream(30);
  };
}
