import express, { Request, Response } from 'express';

const app = express();
const PORT = 3000;

app.get('*', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`Операційна система (ASM + C++) готова.
Ніякого HTML більше немає.

Як отримати та запустити ОС:
1. Натисніть кнопку Settings (Налаштування) у правому верхньому куті AI Studio.
2. Оберіть "Export to ZIP" (Експортувати як ZIP).
3. Розархівуйте файли на вашому комп'ютері.
4. Встановіть nasm, gcc та qemu (наприклад, через apt/brew).
5. Виконайте команду 'make' у терміналі для збірки 'os-image.bin'.
6. Виконайте 'make run' для запуску вашої ОС у віртуальній машині QEMU!`);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
