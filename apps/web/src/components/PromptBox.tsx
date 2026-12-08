import { Play, Sparkles } from 'lucide-react';
import { useId } from 'react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/primitives';

const EXAMPLE_PROMPTS = [
  'Compare all documents and highlight key entities, obligations, and discrepancies',
  'Identify inconsistencies between the application form and supporting documents',
  'Extract key dates, obligations, financial values, and missing information',
  'Compare financial position across declared revenue, audited financials, and bank inflows',
  'Highlight name, address, licence, and revenue discrepancies across all records',
];

interface PromptBoxProps {
  instruction: string;
  selectedCount: number;
  isAnalyzing: boolean;
  onChangeInstruction: (value: string) => void;
  onRunAnalysis: () => void;
}

/**
 * Analysis instruction composer with 5 one-click banking underwriting presets.
 */
export function PromptBox({
  instruction,
  selectedCount,
  isAnalyzing,
  onChangeInstruction,
  onRunAnalysis,
}: PromptBoxProps) {
  const textareaId = useId();
  const hintId = useId();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Analysis Instruction</CardTitle>
        <CardDescription>
          Each selected document is analyzed independently first (Stage 1), then structured facts are compared collectively (Stage 2).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor={textareaId} className="text-xs font-semibold text-foreground">
              Analyst Instruction
            </label>
            <span id={hintId} className="text-xs text-muted-foreground">
              {instruction.length} / 2000 chars
            </span>
          </div>
          <textarea
            id={textareaId}
            rows={3}
            maxLength={2000}
            value={instruction}
            aria-describedby={hintId}
            onChange={(e) => onChangeInstruction(e.target.value)}
            placeholder="Describe what to compare, verify, or extract across the selected documents..."
            className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Quick Preset Instructions
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_PROMPTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeInstruction(preset)}
                className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-left text-xs text-foreground hover:bg-accent transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-muted-foreground">
            {selectedCount < 2
              ? 'Select at least 2 parsed documents to enable comparison.'
              : `Ready to analyze ${selectedCount} selected documents.`}
          </span>
          <Button
            type="button"
            onClick={onRunAnalysis}
            disabled={isAnalyzing || selectedCount < 2 || instruction.trim().length === 0}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {isAnalyzing ? 'Analyzing Documents…' : 'Run Two-Stage Analysis'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
