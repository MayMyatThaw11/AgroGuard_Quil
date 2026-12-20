import React, { useRef } from 'react';
import { FileCode, AlertCircle } from 'lucide-react';
import type { ContractReport } from '../lib/useContractLint';
import { exampleInputLine, lineRange } from '../lib/scenarioReport';

interface CodeEditorProps {
  file: string;
  lint: ContractReport;
  jump: { line: number } | null;
  onReview: () => void;
  onFixLint: () => void;
  codeText: string;
  setCodeText: (text: string) => void;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  file, lint, jump, onReview, onFixLint, codeText, setCodeText
}) => {
  const gutter = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    const input = editor.current;
    if (!jump || !input) return;
    input.focus();
    input.setSelectionRange(...lineRange(input.value, jump.line));
    input.scrollTop = (jump.line - 1) * parseFloat(getComputedStyle(input).lineHeight) - input.clientHeight / 2;
    input.scrollLeft = 0;
  }, [jump]);
  const lines = codeText.split('\n');
  const lineCount = lines.length;
  const flaggedLine = exampleInputLine(codeText);
  const errorLines = new Set(lint.diagnostics.filter(d => d.severity === 'ERROR').map(d => d.line));

  return (
    <section className="wb-editor" aria-label="Scenario source editor">
      <div className="wb-editor-head">
        <FileCode size={16} /><span>{file}</span>
        <button onClick={onReview} data-tone={lint.tone}>{lint.label}</button>
      </div>
      {flaggedLine > 0 && (
        <div className="wb-fix">
          <AlertCircle size={16} className="text-[var(--status-warning)] shrink-0" aria-hidden="true" />
          <span>Example input on line {flaggedLine}</span>
          <button className="wb-button" title="Replace this input with AzollaBioCompost"
            onClick={onFixLint}
          >
            Preview example fix
          </button>
        </div>
      )}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div
          ref={gutter}
          aria-hidden="true"
          className="w-12 shrink-0 overflow-hidden py-3 text-right pr-3 text-[var(--text-tertiary)] font-mono-code text-xs leading-6 select-none"
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div
              key={i}
              className={(lint.status === 'offline' && i + 1 === flaggedLine) || errorLines.has(i + 1) ? 'text-[var(--status-error)] font-semibold' : undefined}
            >
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          ref={editor}
          aria-label="Edit agricultural scenario source"
          value={codeText}
          spellCheck={false}
          wrap="off"
          onScroll={event => {
            if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
          }}
          onChange={event => setCodeText(event.target.value)}
          onKeyDown={event => {
            if (!(event.ctrlKey || event.metaKey) || event.key !== ']') return;
            event.preventDefault();
            const input = event.currentTarget;
            const start = input.selectionStart;
            const end = input.selectionEnd;
            input.setRangeText('    ' + input.value.slice(start, end).replaceAll('\n', '\n    '), start, end, 'end');
            setCodeText(input.value);
          }}
          className="flex-1 min-w-0 resize-none bg-transparent py-3 px-3 font-mono-code text-xs leading-6 text-[var(--text-primary)] border-0 ring-0 focus:ring-0"
        />
      </div>
      <div className="wb-editor-info">
        {lineCount} lines · Independent draft · In memory only <span>Ctrl + ] to indent</span>
      </div>
    </section>
  );
};
