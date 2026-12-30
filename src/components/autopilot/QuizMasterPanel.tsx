import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import { SAMPLE_QUIZ_QUESTIONS } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';

export const QuizMasterPanel: React.FC = () => {
  const { theme, triggerDemoState } = useAgentX();

  const [difficulty, setDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const questions = useMemo(() => {
    if (difficulty === 'all') return SAMPLE_QUIZ_QUESTIONS;
    return SAMPLE_QUIZ_QUESTIONS.filter((q) => q.difficulty === difficulty);
  }, [difficulty]);

  const currentQuestion = questions[currentIndex];

  const resetQuiz = (nextDiff?: 'all' | 'easy' | 'medium' | 'hard') => {
    if (nextDiff) setDifficulty(nextDiff);
    setCurrentIndex(0);
    setSelectedOption(null);
    setScore(0);
    setFinished(false);
  };

  const handleSelectOption = (idx: number) => {
    if (selectedOption !== null || !currentQuestion) return;
    setSelectedOption(idx);
    if (idx === currentQuestion.correctIndex) {
      setScore((prev) => prev + 1);
      triggerDemoState('happy');
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      setFinished(true);
      triggerDemoState('success');
    } else {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
    }
  };

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-base font-semibold text-white">
            Quiz Master
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tech rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-slate-300 uppercase">
            Sample Demo Questions
          </span>
          <select
            value={difficulty}
            onChange={(e) =>
              resetQuiz(e.target.value as 'all' | 'easy' | 'medium' | 'hard')
            }
            aria-label="Quiz difficulty"
            className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs text-white focus:outline-none"
          >
            <option value="all">All Difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      </div>

      {questions.length === 0 ? (
        <p className="text-xs text-slate-400">No sample questions for this filter.</p>
      ) : finished ? (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-black/30 p-6 text-center">
          <Award className="mx-auto h-10 w-10 text-emerald-300" />
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              Quiz Complete!
            </h3>
            <p className="mt-1 text-sm text-slate-300">
              Final Score: <span className="font-semibold text-white">{score}</span> /{' '}
              {questions.length} (
              {Math.round((score / questions.length) * 100)}%)
            </p>
          </div>
          <button
            type="button"
            onClick={() => resetQuiz()}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{
              background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry Quiz</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Progress */}
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Question {currentIndex + 1} of {questions.length} ·{' '}
              <span className="uppercase">{currentQuestion.difficulty}</span>
            </span>
            <span className="font-mono-tech">Score: {score}</span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${((currentIndex + 1) / questions.length) * 100}%`,
                background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            />
          </div>

          {/* Question */}
          <p className="text-sm font-medium text-white">
            {currentQuestion.question}
          </p>

          {/* Options */}
          <div className="space-y-2">
            {currentQuestion.options.map((opt, idx) => {
              const answered = selectedOption !== null;
              const isCorrect = idx === currentQuestion.correctIndex;
              const isChosen = idx === selectedOption;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={answered}
                  onClick={() => handleSelectOption(idx)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    !answered
                      ? 'border-white/10 bg-black/30 text-slate-200 hover:border-white/25 hover:bg-white/[0.06]'
                      : isCorrect
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                      : isChosen
                      ? 'border-rose-400/60 bg-rose-500/15 text-rose-100'
                      : 'border-white/5 bg-black/20 text-slate-500'
                  }`}
                >
                  <span>{opt}</span>
                  {answered && isCorrect && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  )}
                  {answered && isChosen && !isCorrect && (
                    <XCircle className="h-4 w-4 text-rose-300" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Explanation & Next */}
          {selectedOption !== null && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-black/35 p-3.5 text-xs">
              <p className="text-slate-300">
                <span className="font-semibold text-white">Explanation: </span>
                {currentQuestion.explanation}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNext}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
                  style={{
                    background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                  }}
                >
                  {currentIndex + 1 >= questions.length ? 'Finish Quiz' : 'Next Question'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
