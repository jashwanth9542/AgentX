import { useCallback, useEffect, useRef, useState } from 'react';

export function useMediaStreams() {
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const cameraRef = useRef<MediaStream | null>(null);
  const screenRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    cameraRef.current = cameraStream;
  }, [cameraStream]);

  useEffect(() => {
    screenRef.current = screenStream;
  }, [screenStream]);

  const stopCamera = useCallback(() => {
    if (cameraRef.current) {
      cameraRef.current.getTracks().forEach((t) => t.stop());
      setCameraStream(null);
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenRef.current) {
      screenRef.current.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
    }
  }, []);

  const stopAllStreams = useCallback(() => {
    stopCamera();
    stopScreenShare();
  }, [stopCamera, stopScreenShare]);

  const toggleCamera = useCallback(async () => {
    setMediaError(null);
    if (cameraRef.current) {
      stopCamera();
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Camera access is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      setCameraStream(stream);
      return true;
    } catch {
      setMediaError('Camera permission denied or no camera available.');
      return false;
    }
  }, [stopCamera]);

  const toggleScreenShare = useCallback(async () => {
    setMediaError(null);
    if (screenRef.current) {
      stopScreenShare();
      return false;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Screen sharing is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          setScreenStream(null);
        };
      }
      setScreenStream(stream);
      return true;
    } catch {
      setMediaError('Screen share cancelled or permission denied.');
      return false;
    }
  }, [stopScreenShare]);

  // Clean up all streams on unmount
  useEffect(() => {
    return () => {
      if (cameraRef.current) {
        cameraRef.current.getTracks().forEach((t) => t.stop());
      }
      if (screenRef.current) {
        screenRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return {
    cameraStream,
    screenStream,
    isCameraOn: Boolean(cameraStream),
    isScreenSharing: Boolean(screenStream),
    mediaError,
    toggleCamera,
    toggleScreenShare,
    stopCamera,
    stopScreenShare,
    stopAllStreams,
  };
}
