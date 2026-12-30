import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Edit2, ShieldAlert, X } from 'lucide-react';
import type { ApprovalRequest } from '../../types/mission';

interface ApprovalModalProps {
  request: ApprovalRequest | null;
  onResolve: (decision: 'approve' | 'reject' | 'modify', modifiedNote?: string) => void;
}

export const ApprovalModal: React.FC<ApprovalModalProps> = ({
  request,
  onResolve,
}) => {
  const [modifying, setModifying] = useState(false);
  const [modifiedText, setModifiedText] = useState('');

  if (!request) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-modal-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="glass-panel w-full max-w-lg space-y-4 rounded-2xl border border-amber-400/35 p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <span className="font-mono-tech text-[10px] text-amber-300 uppercase">
                  Human Approval Required · Simulated Demo
                </span>
                <h3
                  id="approval-modal-title"
                  className="font-display text-base font-semibold text-white"
                >
                  {request.title}
                </h3>
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-black/35 p-3.5 text-xs">
            <div>
              <span className="font-medium text-slate-400">Proposed Action:</span>
              <p className="mt-0.5 text-slate-100">{request.proposedAction}</p>
            </div>

            <div>
              <span className="font-medium text-slate-400">Affected Resources:</span>
              <p className="mt-0.5 text-slate-200">
                {request.affectedResources.join(', ')}
              </p>
            </div>

            <div>
              <span className="font-medium text-slate-400">Possible Consequences:</span>
              <p className="mt-0.5 text-slate-300">{request.consequences}</p>
            </div>
          </div>

          {modifying && (
            <div className="space-y-1.5">
              <label className="block text-xs text-slate-300">
                Modify parameters (e.g., change time slot or duration):
              </label>
              <input
                type="text"
                value={modifiedText}
                onChange={(e) => setModifiedText(e.target.value)}
                placeholder="e.g., Schedule for tomorrow 6:00 PM – 8:00 PM"
                autoFocus
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => onResolve('reject')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              <X className="h-3.5 w-3.5" />
              <span>Reject</span>
            </button>

            {!modifying ? (
              <button
                type="button"
                onClick={() => setModifying(true)}
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                <Edit2 className="h-3.5 w-3.5" />
                <span>Modify</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onResolve('modify', modifiedText);
                  setModifying(false);
                  setModifiedText('');
                }}
                className="rounded-xl bg-amber-500/25 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/35"
              >
                Save &amp; Approve
              </button>
            )}

            <button
              type="button"
              onClick={() => onResolve('approve')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/25 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/35"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Approve</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
