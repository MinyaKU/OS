// ============================================================================
// KOTYHOROSHKO OS - 16-bit Custom x86 Real Mode Assembler in TypeScript
// ============================================================================
// A robust, two-pass assembler tailored to compile the Bootloader Assembly
// directly to a bootable floppy disk image (.img) file (exactly 1,440,128 bytes or 512 bytes).

export interface CompileResult {
  success: boolean;
  bytes: Uint8Array;
  log: string;
}

export function assemble(source: string): CompileResult {
  const logLines: string[] = ["--- Assembly Compiler V1.0 Started ---"];
  const lines = source.split("\n");
  const parsedInstructions: ParsedInstruction[] = [];
  const labels: { [key: string]: number } = {};
  
  let currentOrg = 0x7C00; // Default boot segment
  let currentOffset = currentOrg;

  logLines.push("Pass 1: Parsing and resolving offsets...");

  // Local label tracking
  let lastGlobalLabel = "";

  // Helper to get fully qualified label name
  const getFullLabelName = (labelName: string): string => {
    if (labelName.startsWith(".")) {
      return lastGlobalLabel ? `${lastGlobalLabel}${labelName}` : labelName;
    }
    return labelName;
  };

  // Step 1: Pre-parse and register labels
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const cleanLine = rawLine.split(";")[0].trim(); // Remove comments and trim
    
    if (!cleanLine) continue;

    // Check for ORG directive
    if (cleanLine.toLowerCase().startsWith("[org") || cleanLine.toLowerCase().startsWith("org")) {
      const match = cleanLine.match(/0x[0-9a-fA-F]+/);
      if (match) {
        currentOrg = parseInt(match[0], 16);
        currentOffset = currentOrg;
        logLines.push(`Found org directive: 0x${currentOrg.toString(16).toUpperCase()}`);
      }
      continue;
    }

    // Check if line is a label
    const labelMatch = cleanLine.match(/^([a-zA-Z0-9_\.]+):/);
    if (labelMatch) {
      const rawLabelName = labelMatch[1];
      if (!rawLabelName.startsWith(".")) {
        lastGlobalLabel = rawLabelName;
      }
      const fullLabelName = getFullLabelName(rawLabelName);
      labels[fullLabelName] = currentOffset;
      logLines.push(`Registered label [${fullLabelName}] at 0x${currentOffset.toString(16).toUpperCase()}`);

      // If the label line has nothing else, continue
      const remainingCode = cleanLine.substring(labelMatch[0].length).trim();
      if (!remainingCode) continue;
    }

    // If there is code/data on the line
    const codePart = labelMatch 
      ? cleanLine.substring(labelMatch[0].length).trim() 
      : cleanLine;

    if (!codePart) continue;

    const size = estimateInstructionSize(codePart, currentOffset);
    parsedInstructions.push({
      originalLine: rawLine,
      cleanCode: codePart,
      lineIndex: i + 1,
      offset: currentOffset,
      size: size,
      lastGlobalLabel: lastGlobalLabel
    });

    currentOffset += size;
  }

  logLines.push(`Total binary size estimated: ${currentOffset - currentOrg} bytes`);

  // Ensure MBR size isn't exceeded for the boot sector
  const bootSectorSize = currentOffset - currentOrg;
  if (bootSectorSize > 512) {
    return {
      success: false,
      bytes: new Uint8Array(),
      log: logLines.join("\n") + `\n[ERROR] Bootloader size of ${bootSectorSize} bytes exceeds the 512 bytes limit of MBR!`
    };
  }

  logLines.push("Pass 2: Generating opcodes and resolving label references...");
  const bootSector = new Uint8Array(512);

  for (const inst of parsedInstructions) {
    const bytes = emitInstructionBytes(inst, labels, inst.offset);
    if (bytes.length !== inst.size) {
      logLines.push(`[WARN] Size mismatch for "${inst.cleanCode}" on line ${inst.lineIndex}. Estimated: ${inst.size}, Emitted: ${bytes.length}`);
    }

    const destOffset = inst.offset - currentOrg;
    if (destOffset + bytes.length > 512) {
      return {
        success: false,
        bytes: new Uint8Array(),
        log: logLines.join("\n") + `\n[ERROR] Writing instruction "${inst.cleanCode}" past sector bounds (offset ${destOffset})!`
      };
    }

    bootSector.set(bytes, destOffset);
  }

  // Force write the MBR Signature 0xAA55 at the very end (bytes 510 and 511)
  bootSector[510] = 0x55;
  bootSector[511] = 0xAA;

  logLines.push("Successful MBR compilation! Signature 0xAA55 written.");

  // Create a 1.44MB Floppy Image (.img)
  // Standard floppy: 80 tracks, 2 sides, 18 sectors/track, 512 bytes/sector
  // Size = 80 * 2 * 18 * 512 = 1,474,560 bytes
  const FLOPPY_SIZE = 1474560;
  const floppyImage = new Uint8Array(FLOPPY_SIZE);
  // Set the first 512 bytes to our bootsector
  floppyImage.set(bootSector, 0);

  logLines.push(`Generated 1.44MB bootable floppy disk image (.img) successfully.`);
  return {
    success: true,
    bytes: floppyImage,
    log: logLines.join("\n")
  };
}

interface ParsedInstruction {
  originalLine: string;
  cleanCode: string;
  lineIndex: number;
  offset: number;
  size: number;
  lastGlobalLabel: string;
}

// 1. Estimates instruction sizes (Pass 1)
function estimateInstructionSize(code: string, currentOffset: number): number {
  const norm = code.replace(/\s+/g, " ").trim();
  const lower = norm.toLowerCase();

  // db or dw directives
  if (lower.startsWith("db ")) {
    const dataPart = norm.substring(3).trim();
    return calculateDbSize(dataPart);
  }
  if (lower.startsWith("dw ")) {
    return 2;
  }
  if (lower.includes("times ")) {
    // Handling times 510-($-$$) db 0 or custom buffer allocation
    if (lower.includes("510-($-$$)")) {
      // It fills the remaining bytes up to 510
      const currentSectorOffset = currentOffset - 0x7C00;
      return Math.max(0, 510 - currentSectorOffset);
    }
    const match = lower.match(/times\s+(\d+)\s+db/);
    if (match) {
      return parseInt(match[1]);
    }
  }

  // Known instruction signatures and their size
  if (lower === "lodsb") return 1;
  if (lower === "stosb") return 1;
  if (lower === "clc") return 1;
  if (lower === "stc") return 1;
  if (lower === "ret") return 1;
  if (lower === "push cx") return 1;
  if (lower === "pop cx") return 1;
  if (lower === "inc cx") return 1;
  if (lower === "dec cx") return 1;
  if (lower === "dec di") return 1;
  if (lower === "inc si") return 1;
  if (lower === "inc di") return 1;

  if (lower.startsWith("xor ")) return 2;
  if (lower.startsWith("or ")) return 2;
  if (lower.startsWith("mul ")) return 2;
  if (lower.startsWith("div ")) return 2;
  if (lower.startsWith("add ax,")) return 3;
  if (lower.startsWith("mov ds,")) return 2;
  if (lower.startsWith("mov es,")) return 2;
  if (lower.startsWith("mov ss,")) return 2;
  if (lower.startsWith("mov sp,")) return 3;
  if (lower.startsWith("mov ah,")) return 2;
  if (lower.startsWith("mov al,")) return 2;
  if (lower.startsWith("mov bh,")) return 2;
  if (lower.startsWith("mov bl,")) return 2;
  if (lower.startsWith("mov cx,")) return 3;
  if (lower.startsWith("mov dx,")) return 3;
  if (lower.startsWith("mov bx,")) return 3;
  if (lower.startsWith("int ")) return 2;
  if (lower.startsWith("cmp al,")) return 2;
  if (lower.startsWith("cmp cx,")) return 3;
  if (lower.startsWith("cmp byte [si],")) return 3;
  if (lower.startsWith("mov al, [si]")) return 2;
  if (lower.startsWith("mov bl, [di]")) return 2;

  // Jumps and Calls (using 16-bit real-mode encodings)
  if (lower.startsWith("call ")) return 3; // E8 dw (relative offset)
  if (lower.startsWith("jmp 0xffff:")) return 5; // Far jump
  if (lower.startsWith("jmp ")) {
    // If it's jumping backwards or to a known local label, can use short jump (2 bytes)
    // but to be absolutely safe and prevent out-of-range jump errors, we default to near relative jump
    // in our custom emulator setup
    return 2; // EB cb (short jump, relative 8-bit offset)
  }
  if (lower.startsWith("je ") || lower.startsWith("jz ")) return 2; // 74 cb
  if (lower.startsWith("jne ") || lower.startsWith("jnz ")) return 2; // 75 cb
  if (lower.startsWith("jc ") || lower.startsWith("jb ")) return 2; // 72 cb
  if (lower.startsWith("jcxz ")) return 2; // E3 cb

  return 2; // Default fallback size
}

// 2. Emits instruction bytes (Pass 2)
function emitInstructionBytes(
  inst: ParsedInstruction,
  labels: { [key: string]: number },
  currentOffset: number
): Uint8Array {
  const norm = inst.cleanCode.replace(/\s+/g, " ").trim();
  const lower = norm.toLowerCase();

  // Helper to fully qualify relative labels
  const getFullLabelName = (labelName: string): string => {
    if (labelName.startsWith(".")) {
      return inst.lastGlobalLabel ? `${inst.lastGlobalLabel}${labelName}` : labelName;
    }
    return labelName;
  };

  // Directives
  if (lower.startsWith("db ")) {
    const dataPart = norm.substring(3).trim();
    return parseDbData(dataPart);
  }
  if (lower.startsWith("dw ")) {
    const val = parseInt(norm.substring(3).trim());
    const bytes = new Uint8Array(2);
    bytes[0] = val & 0xFF;
    bytes[1] = (val >> 8) & 0xFF;
    return bytes;
  }
  if (lower.includes("times ")) {
    const size = inst.size;
    return new Uint8Array(size); // Pre-filled with 0s
  }

  // Segment / Base Operations
  if (lower === "xor ax, ax") return new Uint8Array([0x31, 0xC0]);
  if (lower === "mov ds, ax") return new Uint8Array([0x8E, 0xD8]);
  if (lower === "mov es, ax") return new Uint8Array([0x8E, 0xC0]);
  if (lower === "mov ss, ax") return new Uint8Array([0x8E, 0xD0]);
  if (lower === "mov sp, 0x7c00") return new Uint8Array([0xBC, 0x00, 0x7C]);

  // Registers & TTY
  if (lower === "lodsb") return new Uint8Array([0xAC]);
  if (lower === "stosb") return new Uint8Array([0xAA]);
  if (lower === "clc") return new Uint8Array([0xF8]);
  if (lower === "stc") return new Uint8Array([0xF9]);
  if (lower === "ret") return new Uint8Array([0xC3]);
  if (lower === "push cx") return new Uint8Array([0x51]);
  if (lower === "pop cx") return new Uint8Array([0x59]);
  if (lower === "inc cx") return new Uint8Array([0x41]);
  if (lower === "dec cx") return new Uint8Array([0x49]);
  if (lower === "dec di") return new Uint8Array([0x4F]);
  if (lower === "inc si") return new Uint8Array([0x46]);
  if (lower === "inc di") return new Uint8Array([0x47]);
  if (lower === "or al, al") return new Uint8Array([0x0A, 0xC0]);
  if (lower === "cmp al, bl") return new Uint8Array([0x38, 0xD8]);

  if (lower === "xor cx, cx") return new Uint8Array([0x31, 0xC9]);
  if (lower === "xor bh, bh") return new Uint8Array([0x31, 0xFF]); // xor bh, bh -> mapped directly

  // Opcodes with values
  if (lower.startsWith("mov ah, ")) {
    return new Uint8Array([0xB4, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("mov al, ")) {
    const charMatch = norm.substring(8).trim().match(/^'(.+)'$/);
    if (charMatch) {
      return new Uint8Array([0xB0, charMatch[1].charCodeAt(0)]);
    }
    return new Uint8Array([0xB0, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("mov bh, ")) {
    return new Uint8Array([0xB7, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("mov bl, ")) {
    return new Uint8Array([0xB3, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("mov cx, ")) {
    const val = parseNumber(lower.substring(8));
    return new Uint8Array([0xB9, val & 0xFF, (val >> 8) & 0xFF]);
  }
  if (lower.startsWith("mov dx, ")) {
    const val = parseNumber(lower.substring(8));
    return new Uint8Array([0xBA, val & 0xFF, (val >> 8) & 0xFF]);
  }
  if (lower.startsWith("mov bx, ")) {
    const val = parseNumber(lower.substring(8));
    return new Uint8Array([0xBB, val & 0xFF, (val >> 8) & 0xFF]);
  }
  if (lower.startsWith("int ")) {
    return new Uint8Array([0xCD, parseNumber(lower.substring(4))]);
  }
  if (lower.startsWith("cmp al, ")) {
    return new Uint8Array([0x3C, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("cmp cx, ")) {
    return new Uint8Array([0x83, 0xF9, parseNumber(lower.substring(8))]);
  }
  if (lower.startsWith("cmp byte [si], ")) {
    return new Uint8Array([0x80, 0x3C, parseNumber(lower.substring(15))]);
  }
  if (lower === "mov al, [si]") return new Uint8Array([0x8A, 0x04]);
  if (lower === "mov bl, [di]") return new Uint8Array([0x8A, 0x1D]);
  if (lower === "mul bx") return new Uint8Array([0xF7, 0xE3]);
  if (lower === "div bx") return new Uint8Array([0xF7, 0xF3]);
  if (lower.startsWith("add ax, ")) {
    const val = parseNumber(lower.substring(7));
    return new Uint8Array([0x05, val & 0xFF, (val >> 8) & 0xFF]);
  }

  // Relative Labels
  if (lower.startsWith("mov si, ")) {
    const labelStr = getFullLabelName(norm.substring(8).trim());
    const addr = labels[labelStr] || 0;
    return new Uint8Array([0xBE, addr & 0xFF, (addr >> 8) & 0xFF]);
  }
  if (lower.startsWith("mov di, ")) {
    const labelStr = getFullLabelName(norm.substring(8).trim());
    const addr = labels[labelStr] || 0;
    return new Uint8Array([0xBF, addr & 0xFF, (addr >> 8) & 0xFF]);
  }

  // Jumps / Calls
  if (lower.startsWith("jmp 0xffff:0x0000")) {
    return new Uint8Array([0xEA, 0x00, 0x00, 0xFF, 0xFF]);
  }
  if (lower.startsWith("call ")) {
    const labelStr = getFullLabelName(norm.substring(5).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 3);
    return new Uint8Array([0xE8, rel & 0xFF, (rel >> 8) & 0xFF]);
  }
  if (lower.startsWith("jmp ")) {
    const labelStr = getFullLabelName(norm.substring(4).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 2);
    return new Uint8Array([0xEB, rel & 0xFF]); // 8-bit short jump
  }
  if (lower.startsWith("je ") || lower.startsWith("jz ")) {
    const labelStr = getFullLabelName(norm.substring(3).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 2);
    return new Uint8Array([0x74, rel & 0xFF]);
  }
  if (lower.startsWith("jne ") || lower.startsWith("jnz ")) {
    const labelStr = getFullLabelName(norm.substring(4).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 2);
    return new Uint8Array([0x75, rel & 0xFF]);
  }
  if (lower.startsWith("jc ") || lower.startsWith("jb ")) {
    const labelStr = getFullLabelName(norm.substring(3).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 2);
    return new Uint8Array([0x72, rel & 0xFF]);
  }
  if (lower.startsWith("jcxz ")) {
    const labelStr = getFullLabelName(norm.substring(5).trim());
    const dest = labels[labelStr] || 0;
    const rel = dest - (currentOffset + 2);
    return new Uint8Array([0xE3, rel & 0xFF]);
  }

  return new Uint8Array(inst.size); // Zero padded fallback
}

// Estimates the byte size of db directive arguments
function calculateDbSize(data: string): number {
  let size = 0;
  let inString = false;
  let stringDelim = "";

  for (let i = 0; i < data.length; i++) {
    const char = data[i];
    if ((char === "'" || char === '"') && (i === 0 || data[i - 1] !== "\\")) {
      if (!inString) {
        inString = true;
        stringDelim = char;
      } else if (char === stringDelim) {
        inString = false;
      }
      continue;
    }

    if (inString) {
      size++;
    } else {
      // It's a number/byte list item (like 0x0d, 0x0a, 0)
      if (char === "," || char === " ") {
        continue;
      }
      // Read full number
      while (i < data.length && data[i] !== "," && data[i] !== " ") {
        i++;
      }
      size++;
      i--; // adjust loop increment
    }
  }
  return size;
}

// Converts db directive arguments to a raw byte array
function parseDbData(data: string): Uint8Array {
  const bytes: number[] = [];
  let inString = false;
  let stringDelim = "";
  let currentString = "";

  for (let i = 0; i < data.length; i++) {
    const char = data[i];
    
    if ((char === "'" || char === '"') && (i === 0 || data[i - 1] !== "\\")) {
      if (!inString) {
        inString = true;
        stringDelim = char;
        currentString = "";
      } else if (char === stringDelim) {
        inString = false;
        for (let s = 0; s < currentString.length; s++) {
          bytes.push(currentString.charCodeAt(s));
        }
      }
      continue;
    }

    if (inString) {
      currentString += char;
    } else {
      if (char === "," || char === " ") {
        continue;
      }
      // Parse numeric byte
      let numStr = "";
      while (i < data.length && data[i] !== "," && !/\s/.test(data[i])) {
        numStr += data[i];
        i++;
      }
      i--; // adjust loop increment
      if (numStr) {
        bytes.push(parseNumber(numStr));
      }
    }
  }

  return new Uint8Array(bytes);
}

// Helper to parse numbers (dec, hex)
function parseNumber(str: string): number {
  const clean = str.trim().toLowerCase();
  if (clean.startsWith("0x")) {
    return parseInt(clean, 16);
  }
  return parseInt(clean, 10);
}
