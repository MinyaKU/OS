; ==========================================
; KOTYHOROSHKO OS - 16-bit Bootloader Shell
; ==========================================
[org 0x7c00]            ; BIOS load address for MBR

start:
    ; Setup segment registers
    xor ax, ax          ; AX = 0
    mov ds, ax          ; DS = 0
    mov es, ax          ; ES = 0
    mov ss, ax          ; SS = 0
    mov sp, 0x7c00      ; Stack grows downwards from 0x7C00

    ; Clear screen and show intro
    call clear_screen
    mov si, welcome_msg
    call print_string

main_loop:
    ; Print prompt
    mov si, prompt
    call print_string

    ; Read keyboard input into buffer
    mov di, cmd_buffer
    call read_line

    ; Compare input with known commands
    mov si, cmd_buffer
    mov di, cmd_help
    call strcmp
    jc do_help

    mov si, cmd_buffer
    mov di, cmd_clear
    call strcmp
    jc do_clear

    mov si, cmd_buffer
    mov di, cmd_about
    call strcmp
    jc do_about

    mov si, cmd_buffer
    mov di, cmd_matrix
    call strcmp
    jc do_matrix

    mov si, cmd_reboot
    mov di, cmd_buffer
    call strcmp
    jc do_reboot

    ; Check if command is empty
    mov si, cmd_buffer
    cmp byte [si], 0
    je main_loop

    ; Unknown command
    mov si, unknown_msg
    call print_string
    jmp main_loop

do_help:
    mov si, help_msg
    call print_string
    jmp main_loop

do_clear:
    call clear_screen
    jmp main_loop

do_about:
    mov si, about_msg
    call print_string
    jmp main_loop

do_reboot:
    ; Reboot PC via far jump to BIOS reset vector
    jmp 0xffff:0x0000

do_matrix:
    call matrix_effect
    jmp main_loop

; --- Functions ---

; Prints null-terminated string from DS:SI
print_string:
    lodsb               ; AL = [SI], SI++
    or al, al           ; Is AL 0?
    jz .done
    mov ah, 0x0e        ; BIOS TTY print char function
    int 0x10            ; Call video interrupt
    jmp print_string
.done:
    ret

; Reads a line of input into ES:DI (max 63 chars)
read_line:
    xor cx, cx          ; Character count = 0
.loop:
    mov ah, 0x00        ; BIOS read key function
    int 0x16            ; Call keyboard interrupt (AL=ASCII, AH=Scan code)
    
    cmp al, 0x0d        ; Enter key?
    je .done
    
    cmp al, 0x08        ; Backspace?
    je .backspace
    
    cmp cx, 63          ; Buffer full limit?
    je .loop
    
    ; Echo character back to screen
    mov ah, 0x0e
    int 0x10
    
    stosb               ; Store AL at ES:DI, DI++
    inc cx              ; Character count++
    jmp .loop
    
.backspace:
    jcxz .loop          ; If count is 0, do nothing
    dec cx              ; count--
    dec di              ; move buffer pointer back
    
    ; Erase char on screen: backspace, space, backspace
    mov ah, 0x0e
    mov al, 0x08
    int 0x10
    mov al, ' '
    int 0x10
    mov al, 0x08
    int 0x10
    jmp .loop
    
.done:
    xor al, al          ; Null terminator
    stosb               ; Store it at ES:DI
    
    ; Print CRLF (Carriage Return + Line Feed)
    mov ah, 0x0e
    mov al, 0x0d
    int 0x10
    mov al, 0x0a
    int 0x10
    ret

; Compares two null-terminated strings SI and DI
; Returns Carry Flag (CF) = 1 if equal, 0 if not
strcmp:
.loop:
    mov al, [si]
    mov bl, [di]
    cmp al, bl
    jne .not_equal
    or al, al
    jz .equal
    inc si
    inc di
    jmp .loop
.not_equal:
    clc                 ; Clear Carry Flag (not equal)
    ret
.equal:
    stc                 ; Set Carry Flag (equal)
    ret

; Clears the screen and resets cursor position
clear_screen:
    mov ah, 0x00        ; Set video mode
    mov al, 0x03        ; Mode 3: 80x25 color text
    int 0x10            ; Call video interrupt
    ret

; Displays a falling matrix-style digital rain effect
matrix_effect:
    call clear_screen
    mov cx, 150         ; Number of iterations
.loop:
    push cx
    
    ; Get clock ticks for pseudo-random number
    xor ax, ax
    int 0x1a            ; CX:DX = clock ticks
    mov ax, dx
    xor dx, dx
    mov bx, 80          ; 80 columns
    div bx              ; DX = Column (0-79)
    push dx             ; Save column
    
    ; Get another pseudo-random number for Row (0-24)
    xor ax, ax
    int 0x1a
    mov ax, dx
    mov bx, 37          ; multiplier
    mul bx
    add ax, 13
    xor dx, dx
    mov bx, 25          ; 25 rows
    div bx              ; DX = Row (0-24)
    mov dh, dl          ; DH = Row
    pop dx              ; DL = Column
    
    ; Set cursor position (DH=Row, DL=Column)
    mov ah, 0x02
    xor bh, bh          ; Page 0
    int 0x10
    
    ; Get random printable character (ASCII 33-126)
    xor ax, ax
    int 0x1a
    mov ax, dx
    xor dx, dx
    mov bx, 93
    div bx              ; DX = 0-92
    add dl, 33          ; DL = ASCII 33-125
    
    ; Write character with green color attribute
    mov ah, 0x09        ; Write character and attribute
    mov al, dl          ; Character to write
    mov bh, 0           ; Page 0
    mov bl, 0x0a        ; Light Green color (0x0A) on Black (0x00)
    mov cx, 1           ; Write 1 time
    int 0x10
    
    ; Short sleep delay using BIOS wait
    mov cx, 0x00
    mov dx, 0x6000      ; Microseconds delay
    mov ah, 0x86
    int 0x15            ; Call system timer wait
    
    pop cx
    dec cx
    jnz .loop
    
    call clear_screen
    ret

; --- String Data ---
welcome_msg db '==================================================', 0x0d, 0x0a
            db '             KOTYHOROSHKO OS v0.1 (16-bit)         ', 0x0d, 0x0a
            db '==================================================', 0x0d, 0x0a
            db 'Zavantazheno cherez realnyi MBR Bootloader!', 0x0d, 0x0a
            db 'Vvedit "help" dlya spysku komand.', 0x0d, 0x0a, 0x0d, 0x0a, 0

prompt      db 'KotyhoroshkoOS> ', 0

unknown_msg db 'Nevidoma komanda! Vvedit "help".', 0x0d, 0x0a, 0

help_msg    db 'Spysok komand:', 0x0d, 0x0a
            db '  help     - Pokazaty tsey spysok', 0x0d, 0x0a
            db '  clear    - Ochystyty ekran', 0x0d, 0x0a
            db '  about    - Informatsiya pro systemu', 0x0d, 0x0a
            db '  matrix   - Matrix rain effect!', 0x0d, 0x0a
            db '  reboot   - Perezavantazyty PK', 0x0d, 0x0a, 0

about_msg   db 'Kotyhoroshko OS - tse realna 16-bitna operatsiyna', 0x0d, 0x0a
            db 'systema x86, yaka povnistyu vmishchuyetsya v odyn', 0x0d, 0x0a
            db 'boot-sector (512 bait) ta pratsyue bez poserednykiv.', 0x0d, 0x0a
            db 'Kod napysano na chystomu ASM (sintaksys NASM).', 0x0d, 0x0a, 0

cmd_help    db 'help', 0
cmd_clear   db 'clear', 0
cmd_about   db 'about', 0
cmd_matrix  db 'matrix', 0
cmd_reboot  db 'reboot', 0

cmd_buffer  times 64 db 0   ; Buffer for user input

; Fill the rest of the 512 bytes with zeros and end with MBR signature
times 510-($-$$) db 0
dw 0xaa55
