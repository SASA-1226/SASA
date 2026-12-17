import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { Conversation } from '../types/sasa';

function sanitizeFilename(name: string, fallback: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return cleaned || fallback;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMessageTextToHtml(text: string): string {
  // Split by fenced code blocks ```lang ... ```
  const segments = text.split(/(```[\w-]*\n[\s\S]*?```)/g);
  return segments
    .map((seg) => {
      const codeMatch = seg.match(/^```([\w-]*)\n([\s\S]*?)```$/);
      if (codeMatch) {
        const lang = escapeHtml(codeMatch[1] || 'code');
        const code = escapeHtml(codeMatch[2].replace(/\n$/, ''));
        return `
          <div dir="ltr" style="margin: 10px 0; border-radius: 8px; overflow: hidden; border: 1px solid #1e293b; background: #0f172a;">
            <div style="padding: 6px 12px; background: #1e293b; color: #94a3b8; font-family: 'JetBrains Mono', monospace; font-size: 11px; text-transform: lowercase;">
              ${lang}
            </div>
            <pre style="margin: 0; padding: 12px; color: #f8fafc; font-family: 'JetBrains Mono', monospace; font-size: 11.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-word;">${code}</pre>
          </div>
        `;
      }

      if (!seg.trim()) return '';

      // Basic safe inline formatting for clean PDF readability
      const escaped = escapeHtml(seg.trim())
        .replace(/^### (.+)$/gm, '<div style="font-weight:700;font-size:14px;margin:10px 0 4px;color:#0f172a;">$1</div>')
        .replace(/^## (.+)$/gm, '<div style="font-weight:700;font-size:15px;margin:12px 0 6px;color:#0f172a;">$1</div>')
        .replace(/^# (.+)$/gm, '<div style="font-weight:800;font-size:16px;margin:12px 0 6px;color:#0f172a;">$1</div>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code dir="ltr" style="font-family:\'JetBrains Mono\',monospace;font-size:12px;background:#e2e8f0;color:#1d4ed8;padding:1px 5px;border-radius:4px;">$1</code>')
        .replace(/\n/g, '<br/>');

      return `<div style="font-size: 13.5px; line-height: 1.75; color: #1e293b; margin-bottom: 6px;">${escaped}</div>`;
    })
    .join('');
}

async function renderHtmlContainerToPdf(
  innerHtml: string,
  filename: string
): Promise<void> {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('dir', 'rtl');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-100000px';
  wrapper.style.top = '0';
  wrapper.style.width = '794px';
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.color = '#0f172a';
  wrapper.style.fontFamily = "'IBM Plex Sans Arabic', 'Cairo', sans-serif";
  wrapper.style.padding = '36px 40px';
  wrapper.style.boxSizing = 'border-box';
  wrapper.innerHTML = innerHtml;

  document.body.appendChild(wrapper);

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const canvas = await html2canvas(wrapper, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 10;
    const contentWidthMm = pageWidthMm - marginMm * 2;
    const usablePageHeightMm = pageHeightMm - marginMm * 2;

    const pxPerMm = canvas.width / contentWidthMm;
    const pageHeightPx = Math.floor(usablePageHeightMm * pxPerMm);

    let offsetY = 0;
    let pageIndex = 0;

    while (offsetY < canvas.height) {
      const sliceHeightPx = Math.min(pageHeightPx, canvas.height - offsetY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeightPx;

      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          offsetY,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx
        );
      }

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
      const sliceHeightMm = sliceHeightPx / pxPerMm;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(
        imgData,
        'JPEG',
        marginMm,
        marginMm,
        contentWidthMm,
        sliceHeightMm
      );

      offsetY += sliceHeightPx;
      pageIndex += 1;
    }

    pdf.save(filename);
  } finally {
    document.body.removeChild(wrapper);
  }
}

export function exportConversationAsMarkdown(conversation: Conversation): void {
  const dateStr = new Date(conversation.updatedAt).toLocaleString('ar-EG');
  const modeLabel =
    conversation.mode === 'code' ? 'مختبر البرمجة' : 'المحادثة والأسئلة';

  const lines: string[] = [
    `# ${conversation.title}`,
    '',
    `> المصدر: صاصا — استوديو الذكاء الاصطناعي المتكامل · ${modeLabel} · ${dateStr}`,
    '',
    '---',
    '',
  ];

  for (const msg of conversation.messages) {
    const speaker = msg.role === 'user' ? '## المستخدم' : '## صاصا';
    lines.push(speaker);
    lines.push('');

    if (msg.thoughts && msg.thoughts.trim()) {
      lines.push('> **مسار التفكير والتحليل:**');
      lines.push(
        msg.thoughts
          .trim()
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      );
      lines.push('');
    }

    if (msg.text) {
      lines.push(msg.text.trim());
      lines.push('');
    }

    if (msg.sources && msg.sources.length > 0) {
      lines.push('**المصادر المرجعية:**');
      for (const src of msg.sources) {
        lines.push(`- [${src.title}](${src.uri})`);
      }
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  }

  const mdContent = lines.join('\n');
  const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
  const baseName = sanitizeFilename(conversation.title, 'sasa-conversation');
  downloadBlob(blob, `${baseName}.md`);
}

export async function exportConversationAsPdf(
  conversation: Conversation
): Promise<void> {
  const dateStr = new Date(conversation.updatedAt).toLocaleString('ar-EG');
  const modeLabel =
    conversation.mode === 'code' ? 'مختبر البرمجة' : 'المحادثة والأسئلة';

  const messagesHtml = conversation.messages
    .map((msg) => {
      const isUser = msg.role === 'user';
      const label = isUser ? 'المستخدم' : 'صاصا';
      const badgeColor = isUser ? '#2563eb' : '#0f172a';
      const bg = isUser ? '#eff6ff' : '#f8fafc';
      const border = isUser ? '#bfdbfe' : '#e2e8f0';

      const thoughtsHtml =
        msg.thoughts && msg.thoughts.trim()
          ? `<div style="margin-bottom:8px;padding:8px 12px;border-radius:6px;background:#f1f5f9;border:1px solid #cbd5e1;font-size:12px;color:#475569;">
               <div style="font-weight:700;margin-bottom:4px;">مسار التفكير:</div>
               <div style="white-space:pre-wrap;line-height:1.6;">${escapeHtml(msg.thoughts.trim())}</div>
             </div>`
          : '';

      const bodyHtml = msg.text ? renderMessageTextToHtml(msg.text) : '';

      const sourcesHtml =
        msg.sources && msg.sources.length > 0
          ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#475569;">
               <strong>المصادر:</strong> ${msg.sources
                 .map((s) => escapeHtml(s.title))
                 .join(' · ')}
             </div>`
          : '';

      return `
        <div style="margin-bottom:14px;padding:14px 16px;border-radius:10px;background:${bg};border:1px solid ${border};">
          <div style="font-size:12px;font-weight:700;color:${badgeColor};margin-bottom:6px;">
            ${label}
          </div>
          ${thoughtsHtml}
          ${bodyHtml}
          ${sourcesHtml}
        </div>
      `;
    })
    .join('');

  const fullHtml = `
    <div style="border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 18px;">
      <div style="font-family: 'Cairo', sans-serif; font-size: 20px; font-weight: 800; color: #0f172a;">
        ${escapeHtml(conversation.title)}
      </div>
      <div style="font-size: 12px; color: #64748b; margin-top: 4px;">
        صاصا — استوديو الذكاء الاصطناعي المتكامل · ${escapeHtml(modeLabel)} · ${escapeHtml(dateStr)}
      </div>
    </div>
    ${messagesHtml}
  `;

  const baseName = sanitizeFilename(conversation.title, 'sasa-conversation');
  await renderHtmlContainerToPdf(fullHtml, `${baseName}.pdf`);
}

export function exportCodeAsMarkdown(
  code: string,
  language: string,
  title = 'مقتطف برمجي من صاصا'
): void {
  const dateStr = new Date().toLocaleString('ar-EG');
  const lang = (language || 'text').toLowerCase();
  const content = [
    `# ${title}`,
    '',
    `> اللغة: \`${lang}\` · التاريخ: ${dateStr} · صاصا`,
    '',
    `\`\`\`${lang}`,
    code,
    '```',
    '',
  ].join('\n');

  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const baseName = sanitizeFilename(title, `sasa-code-${lang}`);
  downloadBlob(blob, `${baseName}.md`);
}

export async function exportCodeAsPdf(
  code: string,
  language: string,
  title = 'مقتطف برمجي من صاصا'
): Promise<void> {
  const dateStr = new Date().toLocaleString('ar-EG');
  const lang = escapeHtml((language || 'text').toLowerCase());

  const fullHtml = `
    <div style="border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 16px;">
      <div style="font-family: 'Cairo', sans-serif; font-size: 18px; font-weight: 800; color: #0f172a;">
        ${escapeHtml(title)}
      </div>
      <div style="font-size: 12px; color: #64748b; margin-top: 4px;">
        صاصا — مختبر البرمجة · اللغة: ${lang} · ${escapeHtml(dateStr)}
      </div>
    </div>
    <div dir="ltr" style="border-radius: 10px; overflow: hidden; border: 1px solid #1e293b; background: #0f172a;">
      <div style="padding: 8px 14px; background: #1e293b; color: #cbd5e1; font-family: 'JetBrains Mono', monospace; font-size: 12px;">
        ${lang}
      </div>
      <pre style="margin: 0; padding: 14px; color: #f8fafc; font-family: 'JetBrains Mono', monospace; font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word;">${escapeHtml(code)}</pre>
    </div>
  `;

  const baseName = sanitizeFilename(title, `sasa-code-${language || 'snippet'}`);
  await renderHtmlContainerToPdf(fullHtml, `${baseName}.pdf`);
}
