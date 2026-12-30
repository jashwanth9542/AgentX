import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, MonitorUp, X } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

const StreamVideo: React.FC<{ stream: MediaStream; muted?: boolean }> = ({
  stream,
  muted = true,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className="h-24 w-36 rounded-xl object-cover sm:h-28 sm:w-44"
    />
  );
};

export const LiveMediaPreview: React.FC = () => {
  const { media } = useAgentX();

  if (!media.cameraStream && !media.screenStream) {
    return null;
  }

  return (
    <div className="fixed right-4 bottom-28 z-30 flex flex-col gap-2.5 sm:right-6 sm:bottom-28">
      <AnimatePresence>
        {media.cameraStream && (
          <motion.div
            key="cam-pip"
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="glass-panel relative overflow-hidden rounded-2xl p-1.5"
          >
            <StreamVideo stream={media.cameraStream} />
            <div className="mt-1 flex items-center justify-between px-1.5 pb-0.5 text-[10px] text-slate-300">
              <span className="flex items-center gap-1">
                <Camera className="h-3 w-3 text-cyan-300" />
                Camera Live
              </span>
              <button
                type="button"
                onClick={media.stopCamera}
                aria-label="Stop camera"
                className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </motion.div>
        )}

        {media.screenStream && (
          <motion.div
            key="screen-pip"
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="glass-panel relative overflow-hidden rounded-2xl p-1.5"
          >
            <StreamVideo stream={media.screenStream} />
            <div className="mt-1 flex items-center justify-between px-1.5 pb-0.5 text-[10px] text-slate-300">
              <span className="flex items-center gap-1">
                <MonitorUp className="h-3 w-3 text-violet-300" />
                Screen Shared
              </span>
              <button
                type="button"
                onClick={media.stopScreenShare}
                aria-label="Stop screen share"
                className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
