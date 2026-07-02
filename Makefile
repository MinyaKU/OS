ASM=nasm
CC=g++
LD=ld

# Потрібно встановити прапорці для компіляції під 32-бітний режим для сумісності
CFLAGS=-m32 -ffreestanding -c
LDFLAGS=-m elf_i386 -Ttext 0x1000 --oformat binary

all: os-image.bin

# Завантажувальний сектор (MBR)
boot.bin: src/os/boot.asm
	$(ASM) src/os/boot.asm -f bin -o boot.bin

# Ядро на C++
kernel.o: src/os/kernel.cpp
	$(CC) $(CFLAGS) src/os/kernel.cpp -o kernel.o

# Збірка ядра
kernel.bin: kernel.o
	$(LD) $(LDFLAGS) kernel.o -o kernel.bin

# Фінальний образ операційної системи (Bootloader + Kernel)
os-image.bin: boot.bin kernel.bin
	cat boot.bin kernel.bin > os-image.bin

run: os-image.bin
	qemu-system-i386 -fda os-image.bin

clean:
	rm -f *.bin *.o
