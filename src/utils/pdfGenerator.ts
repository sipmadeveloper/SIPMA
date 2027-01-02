import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

/**
 * Resolve any CSS color string (including Tailwind v4 oklch(), oklab(), color-mix())
 * into a safe rgb()/rgba() string that html2canvas 1.4.x can parse cleanly.
 */
function createColorNormalizer() {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, string>();

  const toSafeRgb = (raw: string): string => {
    if (!raw) return raw;
    const trimmed = raw.trim();
    if (!/(oklch|oklab|color-mix|light-dark|color\()/i.test(trimmed)) {
      return trimmed;
    }
    if (cache.has(trimmed)) return cache.get(trimmed)!;

    let safe = '#0f172a';
    if (ctx) {
      try {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000000';
        ctx.fillStyle = trimmed;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        if (a === 0) {
          safe = 'rgba(0, 0, 0, 0)';
        } else if (a < 255) {
          safe = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
        } else {
          safe = `rgb(${r}, ${g}, ${b})`;
        }
      } catch {
        safe = 'rgb(15, 23, 42)';
      }
    }
    cache.set(trimmed, safe);
    return safe;
  };

  const replaceUnsupportedColors = (value: string): string => {
    if (!value || !/(oklch|oklab|color-mix|light-dark|color\()/i.test(value)) {
      return value;
    }
    // Replace individual color function calls safely handling nested parens
    let result = '';
    let i = 0;
    const regex = /(oklch|oklab|color-mix|light-dark|color)\(/gi;
    while (i < value.length) {
      regex.lastIndex = i;
      const match = regex.exec(value);
      if (!match) {
        result += value.slice(i);
        break;
      }
      result += value.slice(i, match.index);
      let depth = 0;
      let end = match.index;
      for (; end < value.length; end++) {
        if (value[end] === '(') depth++;
        else if (value[end] === ')') {
          depth--;
          if (depth === 0) {
            end++;
            break;
          }
        }
      }
      const token = value.slice(match.index, end);
      result += toSafeRgb(token);
      i = end;
    }
    return result;
  };

  return { toSafeRgb, replaceUnsupportedColors };
}

/**
 * Fallback real A4 PDF builder using jsPDF native vector typography.
 * Ensures users ALWAYS receive a valid .pdf file (never .txt or broken file).
 */
function buildNativePdfFromElement(element: HTMLElement, filename: string): boolean {
  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 16;
    const maxTextWidth = pageWidth - margin * 2;
    let y = margin + 4;

    // Subtle green top bar & frame
    pdf.setFillColor(5, 59, 46);
    pdf.rect(margin, margin - 6, maxTextWidth, 2.5, 'F');
    pdf.setFillColor(234, 184, 73);
    pdf.rect(margin + maxTextWidth * 0.72, margin - 6, maxTextWidth * 0.28, 2.5, 'F');

    const rawLines = (element.innerText || element.textContent || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 0);

    pdf.setTextColor(15, 23, 42);
    rawLines.forEach((line, idx) => {
      if (y > pageHeight - margin - 10) {
        pdf.addPage();
        y = margin + 4;
      }

      const isHeader = idx < 4 || /^(BUKTI PENDAFTARAN|SURAT |KEMENTERIAN|PANITIA|DATA |IDENTITAS |STATUS |INFORMASI )/i.test(line);
      if (isHeader) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(idx === 0 ? 13 : 10.5);
        pdf.setTextColor(5, 59, 46);
      } else {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        pdf.setTextColor(30, 41, 59);
      }

      const wrapped = pdf.splitTextToSize(line, maxTextWidth);
      wrapped.forEach((wLine: string) => {
        if (y > pageHeight - margin - 8) {
          pdf.addPage();
          y = margin + 4;
        }
        pdf.text(wLine, margin, y);
        y += isHeader ? 5.8 : 4.8;
      });
      if (isHeader) {
        y += 1;
      }
    });

    // Footer timestamp
    const totalPages = pdf.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `Dokumen resmi SIPMA · Halaman ${p} dari ${totalPages}`,
        margin,
        pageHeight - 9
      );
    }

    const cleanFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
    pdf.save(cleanFilename);
    return true;
  } catch (err) {
    console.error('Native jsPDF fallback failed:', err);
    return false;
  }
}

/**
 * High-quality client-side PDF generator from DOM Element.
 * Safely strips Tailwind v4 oklch()/oklab() colors in the cloned DOM so html2canvas renders accurately,
 * forces crisp light-mode paper styling even when dark mode is active, and guarantees a real .pdf download.
 */
export async function downloadElementAsPdf(
  elementId: string,
  filename: string
): Promise<boolean> {
  const cleanFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const element = document.getElementById(elementId);
  if (!element) {
    console.warn(`Element #${elementId} not found for PDF generation.`);
    return false;
  }

  try {
    const { replaceUnsupportedColors } = createColorNormalizer();

    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      windowWidth: 1024,
      onclone: (clonedDoc, clonedEl) => {
        // 1. Always render PDF sheets in crisp Light Mode paper theme
        clonedDoc.documentElement.classList.remove('dark');
        clonedDoc.documentElement.style.colorScheme = 'light';
        clonedDoc.body.style.backgroundColor = '#ffffff';
        clonedDoc.body.style.color = '#0f172a';

        // 2. Ensure offscreen / opacity-0 parents are visible in clone
        let curr: HTMLElement | null = clonedEl;
        while (curr && curr !== clonedDoc.body) {
          curr.style.opacity = '1';
          curr.style.visibility = 'visible';
          curr.style.left = '0';
          curr.style.position = 'static';
          curr.style.overflow = 'visible';
          curr = curr.parentElement;
        }
        clonedEl.style.backgroundColor = '#ffffff';
        clonedEl.style.opacity = '1';
        clonedEl.style.visibility = 'visible';
        clonedEl.style.width = '794px';
        clonedEl.style.maxWidth = '794px';
        clonedEl.style.margin = '0 auto';

        // 3. Rewrite Tailwind v4 oklch/oklab/color-mix rules inside cloned <style> tags
        const styleTags = clonedDoc.querySelectorAll('style');
        styleTags.forEach((styleTag) => {
          const cssText = styleTag.textContent || '';
          if (/(oklch|oklab|color-mix|light-dark)/i.test(cssText)) {
            styleTag.textContent = replaceUnsupportedColors(cssText);
          }
        });

        // 4. Normalize computed color properties on all cloned elements
        const view = clonedDoc.defaultView;
        const nodes = [clonedEl, ...Array.from(clonedEl.querySelectorAll<HTMLElement>('*'))];
        nodes.forEach((node) => {
          if (node.tagName === 'IMG') {
            node.setAttribute('crossorigin', 'anonymous');
          }
          if (!view) return;
          const computed = view.getComputedStyle(node);
          const colorProps = [
            'color',
            'backgroundColor',
            'borderTopColor',
            'borderRightColor',
            'borderBottomColor',
            'borderLeftColor',
            'outlineColor',
          ] as const;
          colorProps.forEach((prop) => {
            const val = computed[prop];
            if (val && /(oklch|oklab|color-mix|light-dark|color\()/i.test(val)) {
              node.style[prop] = replaceUnsupportedColors(val);
            }
          });
          const bgImg = computed.backgroundImage;
          if (bgImg && bgImg !== 'none' && /(oklch|oklab|color-mix|light-dark)/i.test(bgImg)) {
            node.style.backgroundImage = replaceUnsupportedColors(bgImg);
          }
          const boxShadow = computed.boxShadow;
          if (boxShadow && boxShadow !== 'none' && /(oklch|oklab|color-mix)/i.test(boxShadow)) {
            node.style.boxShadow = 'none';
          }
        });
      },
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
    const pdfHeight = pdf.internal.pageSize.getHeight(); // 297mm
    const marginMm = 4;
    const contentWidth = pdfWidth - marginMm * 2;
    const imgHeight = (canvas.height * contentWidth) / canvas.width;

    if (imgHeight <= pdfHeight - marginMm * 2) {
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, contentWidth, imgHeight);
    } else {
      let heightLeft = imgHeight;
      let position = marginMm;

      pdf.addImage(imgData, 'JPEG', marginMm, position, contentWidth, imgHeight);
      heightLeft -= pdfHeight - marginMm * 2;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight + marginMm;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', marginMm, position, contentWidth, imgHeight);
        heightLeft -= pdfHeight - marginMm * 2;
      }
    }

    pdf.save(cleanFilename);
    return true;
  } catch (error) {
    console.warn('html2canvas PDF capture failed, using native jsPDF vector fallback:', error);
    return buildNativePdfFromElement(element, cleanFilename);
  }
}
