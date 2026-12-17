import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Loader2,
  Play,
  Terminal,
  X,
} from 'lucide-react';
import { exportCodeAsMarkdown, exportCodeAsPdf } from '../lib/exporters';

const EXPORT_TARGETS = [
  'Python',
  'JavaScript',
  'TypeScript',
  'C++',
  'Go',
  'Rust',
  'Java',
  'C#',
  'PHP',
  'Swift',
  'Kotlin',
  'SQL',
];

interface MarkdownRendererProps {
  content: string;
  onPreviewHtml?: (htmlCode: string) => void;
  onSaveCode?: (code: string, language: string) => void;
  onRunInSandbox?: (code: string, language: 'html' | 'javascript' | 'python') => void;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  onPreviewHtml,
  onSaveCode,
  onRunInSandbox,
}) => {
  return (
    <div className="prose prose-slate dark:prose-invert max-w-none text-[15px] leading-relaxed break-words [&>p]:mb-3 [&>p:last-child]:mb-0 [&>ul]:my-2 [&>ul]:list-disc [&>ul]:pr-5 [&>ol]:my-2 [&>ol]:list-decimal [&>ol]:pr-5 [&>h1]:text-xl [&>h1]:font-bold [&>h1]:mt-4 [&>h1]:mb-2 [&>h2]:text-lg [&>h2]:font-bold [&>h2]:mt-4 [&>h2]:mb-2 [&>h3]:text-base [&>h3]:font-semibold [&>h3]:mt-3 [&>h3]:mb-1.5 [&>table]:w-full [&>table]:text-sm [&>table]:border-collapse [&>table]:my-3 [&_th]:border [&_th]:border-slate-200 [&_th]:dark:border-slate-700 [&_th]:px-3 [&_th]:py-2 [&_th]:bg-slate-100 [&_th]:dark:bg-slate-800/60 [&_td]:border [&_td]:border-slate-200 [&_td]:dark:border-slate-800 [&_td]:px-3 [&_td]:py-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const codeString = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || codeString.includes('\n');

            if (!isBlock) {
              return (
                <code
                  dir="ltr"
                  className="inline-block px-1.5 py-0.5 mx-0.5 text-[13px] font-mono rounded bg-slate-200/70 dark:bg-slate-800 text-blue-700 dark:text-blue-300"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            const language = match?.[1] || 'text';
            return (
              <CodeBlock
                code={codeString}
                language={language}
                onPreviewHtml={onPreviewHtml}
                onSaveCode={onSaveCode}
                onRunInSandbox={onRunInSandbox}
              />
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};

interface CodeBlockProps {
  code: string;
  language: string;
  onPreviewHtml?: (htmlCode: string) => void;
  onSaveCode?: (code: string, language: string) => void;
  onRunInSandbox?: (code: string, language: 'html' | 'javascript' | 'python') => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language,
  onPreviewHtml,
  onSaveCode,
  onRunInSandbox,
}) => {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [convertingLang, setConvertingLang] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertedResult, setConvertedResult] = useState<{
    targetLanguage: string;
    convertedCode: string;
    fileName: string;
    notes: string;
  } | null>(null);
  const [copiedConverted, setCopiedConverted] = useState(false);

  const lowerLang = language.toLowerCase();
  const sandboxLanguage: 'html' | 'javascript' | 'python' | null =
    lowerLang === 'html' || lowerLang === 'htm' || (lowerLang === 'xml' && code.includes('<html'))
      ? 'html'
      : lowerLang === 'javascript' || lowerLang === 'js'
        ? 'javascript'
        : lowerLang === 'python' || lowerLang === 'py'
          ? 'python'
          : null;

  const isRunnableHtml = sandboxLanguage === 'html';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownload = (targetCode = code, fileNameOverride?: string) => {
    const extMap: Record<string, string> = {
      javascript: 'js',
      typescript: 'ts',
      python: 'py',
      html: 'html',
      css: 'css',
      tsx: 'tsx',
      jsx: 'jsx',
      json: 'json',
      sql: 'sql',
      bash: 'sh',
    };
    const ext = extMap[language.toLowerCase()] || language.toLowerCase() || 'txt';
    const blob = new Blob([targetCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileNameOverride || `sasa-code.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = () => {
    if (!onSaveCode) return;
    onSaveCode(code, language);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportCodeAsPdf(code, language, `كود ${language.toUpperCase()} — صاصا`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleConvertLanguage = async (targetLanguage: string) => {
    if (!targetLanguage || convertingLang) return;
    setConvertingLang(true);
    setConvertError(null);
    try {
      const res = await fetch('/api/code/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCode: code,
          sourceLanguage: language,
          targetLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحويل الكود.');
      setConvertedResult({
        targetLanguage,
        convertedCode: data.convertedCode,
        fileName: data.fileName || `converted.${data.extension || 'txt'}`,
        notes: data.notes || '',
      });
    } catch (err) {
      setConvertError(err instanceof Error ? err.message : 'تعذر التحويل.');
    } finally {
      setConvertingLang(false);
    }
  };

  return (
    <div
      dir="ltr"
      className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
        <span className="font-mono font-medium lowercase text-slate-300">{language}</span>
        <div className="flex flex-wrap items-center gap-1.5" dir="rtl">
          {isRunnableHtml && onPreviewHtml && (
            <button
              type="button"
              onClick={() => onPreviewHtml(code)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>معاينة حية</span>
            </button>
          )}
          {sandboxLanguage && onRunInSandbox && (
            <button
              type="button"
              onClick={() => onRunInSandbox(code, sandboxLanguage)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>تشغيل في Sandbox</span>
            </button>
          )}

          {/* Multi-Language Code Export Dropdown */}
          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer">
            {convertingLang ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
            ) : (
              <ArrowLeftRight className="w-3.5 h-3.5 text-blue-400" />
            )}
            <select
              aria-label="تحويل إلى لغة برمجية أخرى"
              disabled={convertingLang}
              value=""
              onChange={(e) => {
                if (e.target.value) handleConvertLanguage(e.target.value);
              }}
              className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-slate-900">
                تحويل للغة...
              </option>
              {EXPORT_TARGETS.map((lang) => (
                <option key={lang} value={lang} className="bg-slate-900">
                  {lang}
                </option>
              ))}
            </select>
          </label>

          {onSaveCode && (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="حفظ في المعرض"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{saved ? 'تم الحفظ' : 'حفظ'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => exportCodeAsMarkdown(code, language, `كود ${language.toUpperCase()} — صاصا`)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="تصدير كملف Markdown"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>MD</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="تصدير كملف PDF"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownload()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="تنزيل الملف"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تنزيل</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-800 text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-6 font-mono text-slate-100 m-0">
        <code>{code}</code>
      </pre>

      {convertError && (
        <div dir="rtl" className="px-4 py-2 bg-red-950/60 border-t border-red-800 text-xs text-red-300">
          {convertError}
        </div>
      )}

      {convertedResult && (
        <div className="border-t border-blue-500/30 bg-[#0B101A]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-blue-950/40 text-xs" dir="rtl">
            <div className="flex items-center gap-2 text-blue-300 font-semibold">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>النسخة المحوّلة إلى {convertedResult.targetLanguage}</span>
              <span className="font-mono text-[11px] text-slate-400">({convertedResult.fileName})</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(convertedResult.convertedCode);
                  setCopiedConverted(true);
                  setTimeout(() => setCopiedConverted(false), 1600);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                {copiedConverted ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedConverted ? 'تم النسخ' : 'نسخ'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownload(convertedResult.convertedCode, convertedResult.fileName)
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تنزيل {convertedResult.fileName}</span>
              </button>
              <button
                type="button"
                onClick={() => setConvertedResult(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {convertedResult.notes && (
            <div dir="rtl" className="px-4 py-1.5 text-[11px] text-slate-400 border-b border-slate-800/60">
              {convertedResult.notes}
            </div>
          )}
          <pre dir="ltr" className="p-4 overflow-x-auto text-[12.5px] leading-6 font-mono text-emerald-200 m-0">
            <code>{convertedResult.convertedCode}</code>
          </pre>
        </div>
      )}
    </div>
  );
};

