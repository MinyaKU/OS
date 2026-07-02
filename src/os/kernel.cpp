// ==========================================
// KOTYHOROSHKO OS - 32-bit/64-bit C++ Kernel
// ==========================================
// Tse pryklad yadra na C++, yake zavantazhuyetsya
// pislya perekhodu bootloadera u Zakhyshchenyi Rezhim (Protected Mode).

#define VIDEO_MEMORY 0xB8000
#define SCREEN_WIDTH 80
#define SCREEN_HEIGHT 25
#define WHITE_ON_BLACK 0x07

// Port I/O helper functions in Assembly
extern "C" {
    void outb(unsigned short port, unsigned char val) {
        __asm__ __volatile__("outb %0, %1" : : "a"(val), "Nd"(port));
    }
    
    unsigned char inb(unsigned short port) {
        unsigned char ret;
        __asm__ __volatile__("inb %1, %0" : "=a"(ret) : "Nd"(port));
        return ret;
    }
}

// Custom simple types
typedef unsigned short uint16_t;
typedef unsigned char uint8_t;
typedef unsigned int uint32_t;

class VGA_Screen {
private:
    uint16_t* video_memory;
    int cursor_x;
    int cursor_y;

public:
    VGA_Screen() {
        video_memory = (uint16_t*)VIDEO_MEMORY;
        cursor_x = 0;
        cursor_y = 0;
    }

    void clear() {
        for (int i = 0; i < SCREEN_WIDTH * SCREEN_HEIGHT; i++) {
            video_memory[i] = (WHITE_ON_BLACK << 8) | ' ';
        }
        cursor_x = 0;
        cursor_y = 0;
        update_cursor();
    }

    void print_char(char c, uint8_t color = WHITE_ON_BLACK) {
        if (c == '\n') {
            cursor_x = 0;
            cursor_y++;
        } else if (c == '\r') {
            cursor_x = 0;
        } else {
            int index = cursor_y * SCREEN_WIDTH + cursor_x;
            video_memory[index] = (color << 8) | c;
            cursor_x++;
        }

        // Handle text wrapping
        if (cursor_x >= SCREEN_WIDTH) {
            cursor_x = 0;
            cursor_y++;
        }

        // Handle scrolling
        if (cursor_y >= SCREEN_HEIGHT) {
            scroll();
        }

        update_cursor();
    }

    void print_string(const char* str, uint8_t color = WHITE_ON_BLACK) {
        for (int i = 0; str[i] != '\0'; i++) {
            print_char(str[i], color);
        }
    }

    void scroll() {
        // Shift rows up
        for (int y = 1; y < SCREEN_HEIGHT; y++) {
            for (int x = 0; x < SCREEN_WIDTH; x++) {
                int dest = (y - 1) * SCREEN_WIDTH + x;
                int src = y * SCREEN_WIDTH + x;
                video_memory[dest] = video_memory[src];
            }
        }
        // Clear bottom row
        for (int x = 0; x < SCREEN_WIDTH; x++) {
            int index = (SCREEN_HEIGHT - 1) * SCREEN_WIDTH + x;
            video_memory[index] = (WHITE_ON_BLACK << 8) | ' ';
        }
        cursor_y = SCREEN_HEIGHT - 1;
    }

    void update_cursor() {
        uint16_t position = cursor_y * SCREEN_WIDTH + cursor_x;
        
        // Send CRT Controller Registers to VGA Board
        outb(0x3D4, 0x0F);
        outb(0x3D5, (uint8_t)(position & 0xFF));
        outb(0x3D4, 0x0E);
        outb(0x3D5, (uint8_t)((position >> 8) & 0xFF));
    }
};

// Global instance of Screen
VGA_Screen screen;

// Entry point of our C++ Kernel
extern "C" void kernel_main() {
    screen.clear();
    
    screen.print_string("==================================================\n", 0x0E); // Yellow
    screen.print_string("   VITAYEMO V YADRI OPERATSIYNOYI SYSTEMY (C++)   \n", 0x0A); // Light Green
    screen.print_string("==================================================\n\n", 0x0E);
    
    screen.print_string("C++ Kernel zavantazheno v realnomu zakhyshchenomu rezhymi (32-bit Protected Mode).\n");
    screen.print_string("VGA Video Pam'yat (0xB8000) ініціалізована успішно.\n\n");
    
    screen.print_string("[INFO] Systema hotova do vikonannya nizkorivnevikh zapitiv.\n", 0x0B); // Cyan
}
