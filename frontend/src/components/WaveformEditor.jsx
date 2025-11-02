import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Box, Typography, IconButton, Slider, Chip, Menu, MenuItem, Dialog, DialogTitle, DialogContent, DialogActions, Button, FormControlLabel, Checkbox, FormControl, InputLabel, Select } from '@mui/material';
import { 
  PlayArrow, 
  Pause, 
  Stop, 
  VolumeUp, 
  Delete as DeleteIcon,
  Edit as EditIcon,
  GetApp as DownloadIcon,
  ContentCut as CutIcon,
  Save as SaveIcon,
  Crop as CropIcon,
  CloudUpload as UploadIcon,
  Restore as RevertIcon,
  CleaningServices as DenoiseIcon
} from '@mui/icons-material';
import axios from 'axios';

const API_BASE = '/api';

const WaveformEditor = ({ segment, onUpdate, onDelete, timelineWidth = 800, height = 120 }) => {
  const canvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const interactionCanvasRef = useRef(null);
  
  const [waveformData, setWaveformData] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedRange, setSelectedRange] = useState(null);
  const [volume, setVolume] = useState(segment.volume || 100);
  const [contextMenu, setContextMenu] = useState(null);
  
  // Mouse interaction state
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState(null);
  const [isLongPress, setIsLongPress] = useState(false);
  const [longPressTimer, setLongPressTimer] = useState(null);

  // Audio context for playback
  const [audioContext, setAudioContext] = useState(null);
  const [audioBuffer, setAudioBuffer] = useState(null);
  const [audioSource, setAudioSource] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [cutRange, setCutRange] = useState(null);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [denoiseDialog, setDenoiseDialog] = useState(false);
  const [denoiseParams, setDenoiseParams] = useState({ propDecrease: 0.8, stationary: true });
  const [isDenoising, setIsDenoising] = useState(false);
  const [previewAudio, setPreviewAudio] = useState(null);
  
  // Background music state
  const [backgroundMusicList, setBackgroundMusicList] = useState([]);
  const [selectedBackgroundMusic, setSelectedBackgroundMusic] = useState('');

  useEffect(() => {
    loadWaveformData();
    initAudioContext();
    loadBackgroundMusic();
    // Reset current time when segment timing changes (after editing)
    setCurrentTime(0);
    return () => {
      if (audioSource) {
        audioSource.stop();
      }
    };
  }, [segment.id, segment.end_ms, segment.start_ms]);

  // Update selected background music when segment changes (only if list is loaded)
  useEffect(() => {
    if (backgroundMusicList.length > 0) {
      if (segment.background_music_id) {
        const bgMusicId = String(segment.background_music_id);
        const isValidId = backgroundMusicList.some(music => String(music.id) === bgMusicId);
        setSelectedBackgroundMusic(isValidId ? bgMusicId : '');
      } else {
        setSelectedBackgroundMusic('');
      }
    }
  }, [segment.background_music_id, backgroundMusicList]);



  const [overrideFilePath, setOverrideFilePath] = useState(null); // immediate-use of freshly uploaded audio

  useEffect(() => {
    // Load audio buffer when both audioContext and segment are ready, or when segment timing changes,
    // or when background music changes, or when we have a freshly uploaded file override.
    const hasAnyAudio = !!segment.background_music_id || !!segment.file_path || !!overrideFilePath;
    if (audioContext && hasAnyAudio) {
      loadAudioBuffer();
    }
  }, [audioContext, segment.file_path, segment.id, segment.start_ms, segment.end_ms, segment.background_music_id, overrideFilePath]);

  // Clear override once parent props reflect the new file_path, to avoid stale path usage
  useEffect(() => {
    if (overrideFilePath && segment.file_path) {
      setOverrideFilePath(null);
    }
  }, [segment.file_path]);

  // Reload waveform when background music changes
  useEffect(() => {
    loadWaveformData();
  }, [segment.background_music_id]);

  useEffect(() => {
    if (waveformData) {
      drawWaveform();
      drawOverlay();
    }
  }, [waveformData, selectedRange, currentTime, cutRange]);

  // Fallback: if server returns empty/flat waveform, derive peaks from decoded audio buffer
  useEffect(() => {
    if (!audioBuffer) return;
    // If we already have a non-empty waveform (any point > 0), keep it
    const hasUsefulWave = Array.isArray(waveformData?.waveform) && waveformData.waveform.length > 0 && waveformData.waveform.some(v => v > 0);
    if (hasUsefulWave) return;

    try {
      const sr = audioBuffer.sampleRate;
      const ch = Math.min(0, audioBuffer.numberOfChannels - 1) === 0 ? 0 : 0; // use channel 0
      const startSample = Math.max(0, Math.floor((segment.start_ms / 1000) * sr));
      const endSample = Math.min(audioBuffer.length, Math.floor((segment.end_ms / 1000) * sr));
      const totalSamples = Math.max(1, endSample - startSample);
      const targetPoints = Math.max(100, Math.floor(timelineWidth)); // approximate to canvas width
      const bucket = Math.max(1, Math.floor(totalSamples / targetPoints));

      const data = audioBuffer.getChannelData(ch);
      const peaks = new Array(targetPoints).fill(0);
      for (let i = 0; i < targetPoints; i++) {
        const s0 = startSample + i * bucket;
        let s1 = s0 + bucket;
        if (s0 >= endSample) break;
        if (s1 > endSample) s1 = endSample;
        let maxAbs = 0;
        for (let j = s0; j < s1; j++) {
          const v = Math.abs(data[j] || 0);
          if (v > maxAbs) maxAbs = v;
        }
        peaks[i] = maxAbs; // already 0..1
      }

      setWaveformData({
        waveform: peaks,
        duration: segment.end_ms - segment.start_ms,
        sample_rate: sr,
        channels: audioBuffer.numberOfChannels
      });
    } catch (e) {
      console.error('Failed to compute waveform from audio buffer:', e);
    }
  }, [audioBuffer, segment.start_ms, segment.end_ms, timelineWidth]);

  const initAudioContext = () => {
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      setAudioContext(context);
      console.log('Audio context initialized successfully');
    } catch (error) {
      console.error('Failed to initialize audio context:', error);
    }
  };

  const loadWaveformData = async () => {
    try {
      // Always try to get waveform data from API first (backend handles mixed audio, background music, etc.)
      console.log('Loading waveform data for segment:', {
        segmentId: segment.id,
        filePath: segment.file_path,
        backgroundMusicId: segment.background_music_id,
        segmentType: segment.segment_type
      });
      
      const response = await axios.get(`${API_BASE}/segments/${segment.id}/waveform?samples=800`);
      setWaveformData(response.data);
      
      console.log('Waveform data loaded successfully:', {
        duration: response.data.duration,
        sampleRate: response.data.sample_rate,
        channels: response.data.channels,
        waveformPoints: response.data.waveform?.length || 0
      });
    } catch (error) {
      console.error('Failed to load waveform data:', error);
      
      // Only generate mock waveform if segment has no audio capability at all
      if (!segment.file_path && !segment.background_music_id) {
        console.log('No audio source available, generating mock waveform');
        const mockWaveform = Array.from({ length: 800 }, (_, i) => 
          0.05 * Math.sin(i * 0.01) * (1 - i / 800)
        );
        setWaveformData({
          waveform: mockWaveform,
          duration: segment.end_ms - segment.start_ms,
          sample_rate: 44100,
          channels: 1
        });
      } else {
        console.log('Audio source available but waveform failed to load, retrying...');
        // For segments with audio, show empty waveform instead of mock
        setWaveformData({
          waveform: new Array(800).fill(0),
          duration: segment.end_ms - segment.start_ms,
          sample_rate: 44100,
          channels: 1
        });
      }
    }
  };

  const loadBackgroundMusic = async () => {
    try {
      const response = await axios.get(`${API_BASE}/background-music`);
      setBackgroundMusicList(response.data);
      
      // Set selected background music after list loads
      if (segment.background_music_id) {
        const bgMusicId = String(segment.background_music_id);
        const isValidId = response.data.some(music => String(music.id) === bgMusicId);
        setSelectedBackgroundMusic(isValidId ? bgMusicId : '');
      }
    } catch (error) {
      console.error('Failed to load background music:', error);
      setBackgroundMusicList([]);
      setSelectedBackgroundMusic('');
    }
  };

  const loadAudioBuffer = async () => {
    try {
      const hasAnyAudio = !!segment.background_music_id || !!segment.file_path || !!overrideFilePath;
      if (!audioContext || !hasAnyAudio) {
        console.log('Cannot load audio buffer:', { 
          hasAudioContext: !!audioContext, 
          hasFilePath: !!segment.file_path,
          hasOverrideFilePath: !!overrideFilePath,
          hasBackgroundMusic: !!segment.background_music_id
        });
        return;
      }
      
      setIsLoadingAudio(true);
      console.log('Loading audio buffer for segment:', {
        segmentId: segment.id,
        filePath: segment.file_path,
        overrideFilePath,
        backgroundMusicId: segment.background_music_id,
        segmentType: segment.segment_type,
        startMs: segment.start_ms,
        endMs: segment.end_ms,
        duration: segment.end_ms - segment.start_ms
      });
      
      // Add cache-busting parameter to force fresh data
      const cacheBuster = Date.now();
      const sourceUrl = overrideFilePath
        ? `${API_BASE}/files/${overrideFilePath}?v=${cacheBuster}`
        : `${API_BASE}/segments/${segment.id}/audio?v=${cacheBuster}`;
      const response = await fetch(sourceUrl);
      if (!response.ok) {
        console.log('No audio file available for playback - status:', response.status);
        return;
      }
      
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      setAudioBuffer(audioBuffer);
      
      console.log('Audio buffer loaded successfully:', {
        segmentId: segment.id,
        bufferDuration: audioBuffer.duration,
        channels: audioBuffer.numberOfChannels,
        sampleRate: audioBuffer.sampleRate,
        segmentTiming: `${segment.start_ms}ms - ${segment.end_ms}ms`,
        cacheBuster,
        fromOverride: !!overrideFilePath
      });
    } catch (error) {
      console.error('Failed to load audio buffer:', error);
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas || !waveformData) return;

    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    
    // Clear canvas
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);

    // Draw waveform
    const waveform = waveformData.waveform;
    const barWidth = width / waveform.length;
    
    ctx.fillStyle = getSegmentColor(segment.segment_type);
    ctx.globalAlpha = 0.7;
    
    for (let i = 0; i < waveform.length; i++) {
      const barHeight = waveform[i] * height * 0.8;
      const x = i * barWidth;
      const y = (height - barHeight) / 2;
      
      ctx.fillRect(x, y, Math.max(1, barWidth - 1), barHeight);
    }
    
    ctx.globalAlpha = 1;
  };

  const drawOverlay = () => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    
    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    console.log('Drawing overlay:', { 
      selectedRange, 
      cutRange, 
      canvasSize: { width, height },
      waveformData: !!waveformData 
    });

    // Draw selected range
    if (selectedRange) {
      ctx.fillStyle = 'rgba(0, 255, 255, 0.3)';
      ctx.fillRect(selectedRange.start, 0, selectedRange.end - selectedRange.start, height);
      
      ctx.strokeStyle = 'rgba(0, 255, 255, 1)';
      ctx.lineWidth = 2;
      ctx.strokeRect(selectedRange.start, 0, selectedRange.end - selectedRange.start, height);
      
      // Draw play indicator in center of selection
      const centerX = selectedRange.start + (selectedRange.end - selectedRange.start) / 2;
      const centerY = height / 2;
      const playIconSize = 12;
      
      ctx.fillStyle = 'rgba(0, 120, 215, 0.8)';
      ctx.beginPath();
      ctx.moveTo(centerX - playIconSize/2, centerY - playIconSize/2);
      ctx.lineTo(centerX + playIconSize/2, centerY);
      ctx.lineTo(centerX - playIconSize/2, centerY + playIconSize/2);
      ctx.closePath();
      ctx.fill();
      
      console.log('Drew selection with play indicator:', selectedRange);
    }

    // Draw cut range (pending cut area)
    if (cutRange && waveformData) {
      // Both cutRange and waveformData.duration are in milliseconds
      const waveformDurationMs = waveformData.duration;
      const cutStartX = (cutRange.start / waveformDurationMs) * width;
      const cutEndX = (cutRange.end / waveformDurationMs) * width;
      
      // Red overlay for cut area
      ctx.fillStyle = 'rgba(255, 0, 0, 0.4)';
      ctx.fillRect(cutStartX, 0, cutEndX - cutStartX, height);
      
      // Red border for cut area
      ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(cutStartX, 0, cutEndX - cutStartX, height);
      ctx.setLineDash([]);
      
      // Add "CUT" label
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.font = 'bold 12px Arial';
      const textWidth = ctx.measureText('CUT').width;
      const labelX = cutStartX + (cutEndX - cutStartX - textWidth) / 2;
      ctx.fillText('CUT', Math.max(5, labelX), height / 2 + 4);
    }

    // Draw playhead - show red line for current position
    if (waveformData && (currentTime > 0 || isPlaying)) {
      // Use segment duration instead of waveform duration for edited segments
      const segmentDuration = segment.end_ms - segment.start_ms;
      const playheadX = (currentTime / segmentDuration) * width;
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();
    }

    // Draw segment boundaries
    ctx.strokeStyle = '#ffff00';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    
    // Start boundary
    const startX = (segment.start_ms / (segment.end_ms - segment.start_ms + segment.start_ms)) * width;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, height);
    ctx.stroke();
    
    // End boundary
    const endX = (segment.end_ms / (segment.end_ms - segment.start_ms + segment.start_ms)) * width;
    ctx.beginPath();
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, height);
    ctx.stroke();
    
    ctx.setLineDash([]);
  };

  const getSegmentColor = (type) => {
    switch (type) {
      case 'voice': return '#4CAF50';
      case 'background': return '#2196F3';
      case 'effect': return '#FF9800';
      default: return '#9E9E9E';
    }
  };

  const handleMouseDown = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    
    console.log('Mouse down in waveform:', { 
      x, 
      isEditing, 
      rect: rect.width, 
      timelineWidth,
      currentSelection: selectedRange 
    });
    
    setIsDragging(true);
    setDragStart({ x, time: Date.now() });
    
    if (isEditing) {
      // In edit mode, start selection immediately
      setIsLongPress(true);
      console.log('Edit mode: selection enabled immediately');
    } else {
      // In normal mode, require long press for selection
      const timer = setTimeout(() => {
        setIsLongPress(true);
        console.log('Long press activated');
      }, 500);
      setLongPressTimer(timer);
    }

    // Check if clicking in existing selection
    if (selectedRange && x >= selectedRange.start && x <= selectedRange.end) {
      handleRangeClick(x);
    }
  };

  const handleMouseMove = (e) => {
    if (!isDragging || !dragStart) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    
    if (isLongPress || isEditing) {
      // Create selection range in edit mode or after long press
      const start = Math.min(dragStart.x, currentX);
      const end = Math.max(dragStart.x, currentX);
      const newRange = { start, end };
      
      // Only update if there's meaningful drag distance (at least 5 pixels)
      if (Math.abs(end - start) > 5) {
        setSelectedRange(newRange);
        
        console.log('Selection updated:', {
          isEditing,
          isLongPress,
          newRange,
          width: end - start,
          dragStart: dragStart.x,
          currentX
        });
      }
    }
  };

  const handleMouseUp = (e) => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;

    if (!isLongPress && isDragging) {
      if (isEditing) {
        // In edit mode, clicking sets selection start point
        setSelectedRange({ start: x, end: x });
      } else {
        // Normal mode - start playback
        // waveformData.duration is in milliseconds, handlePlayFromPosition expects milliseconds
        const clickTimeMs = (x / timelineWidth) * (waveformData?.duration || 1000);
        handlePlayFromPosition(clickTimeMs);
      }
    }

    setIsDragging(false);
    setDragStart(null);
    setIsLongPress(false);
  };

  const handleDoubleClick = (e) => {
    // Remove selection on double-click
    setSelectedRange(null);
  };

  const handleRangeClick = (x) => {
    if (selectedRange && audioContext && audioBuffer) {
      // waveformData.duration is in milliseconds, keep times in milliseconds for consistency
      const startTimeMs = (selectedRange.start / timelineWidth) * waveformData.duration;
      const endTimeMs = (selectedRange.end / timelineWidth) * waveformData.duration;
      playAudioRange(startTimeMs, endTimeMs);
    }
  };

  const handlePlayFromPosition = (time) => {
    if (!audioContext) {
      console.log('Audio context not initialized');
      alert('Audio context not ready. Please wait a moment and try again.');
      return;
    }
    
    if (!audioBuffer) {
      console.log('Audio buffer not loaded');
      alert('Audio file not loaded. Please wait for the file to load or check if the segment has an audio file.');
      return;
    }

    // Stop any currently playing audio
    if (audioSource) {
      audioSource.stop();
      setAudioSource(null);
    }

    // Create a new audio source
    const source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    
    // Create gain node for volume control
    const gainNode = audioContext.createGain();
    gainNode.gain.value = volume / 100;
    
    // Connect audio graph
    source.connect(gainNode);
    gainNode.connect(audioContext.destination);

    // Calculate offset time in seconds
    // Original logic - let's restore this and add debugging
    const offsetTime = (time / 1000) + (segment.start_ms / 1000);
    const duration = (segment.end_ms - segment.start_ms) / 1000;
    const playDuration = duration - (time / 1000);
    
    // Add validation
    if (offsetTime < 0 || playDuration <= 0 || offsetTime >= audioBuffer.duration) {
      console.error('Invalid playback parameters:', {
        offsetTime,
        playDuration,
        audioBufferDuration: audioBuffer.duration,
        segmentStartMs: segment.start_ms,
        segmentEndMs: segment.end_ms,
        currentTime: time,
        rawCalculation: {
          timeInSeconds: time / 1000,
          segmentStartInSeconds: segment.start_ms / 1000,
          offsetCalc: `(${time}/1000) + (${segment.start_ms}/1000) = ${time/1000} + ${segment.start_ms/1000} = ${offsetTime}`,
          durationCalc: `(${segment.end_ms} - ${segment.start_ms})/1000 = ${(segment.end_ms - segment.start_ms)/1000}`,
          playDurationCalc: `${duration} - ${time/1000} = ${playDuration}`
        }
      });
      return;
    }
    
    console.log('Playback calculation:', {
      segmentId: segment.id,
      segmentStartMs: segment.start_ms,
      segmentEndMs: segment.end_ms,
      segmentDuration: duration,
      audioBufferDuration: audioBuffer?.duration,
      offsetTime,
      playDuration,
      currentTime: time,
      isValid: offsetTime >= 0 && playDuration > 0 && offsetTime < audioBuffer.duration
    });

    // Play from the specified position
    try {
      source.start(0, offsetTime, playDuration);
      console.log('Audio started successfully');
    } catch (error) {
      console.error('Failed to start audio playback:', error);
      console.error('Parameters:', { offsetTime, playDuration, audioBufferDuration: audioBuffer.duration });
      return;
    }
    
    setAudioSource(source);
    setIsPlaying(true);
    setCurrentTime(time);

    // Handle playback end
    source.onended = () => {
      setIsPlaying(false);
      setAudioSource(null);
      // Keep currentTime at the end position instead of resetting to 0
    };

    // Update current time during playback
    const startPlayTime = audioContext.currentTime;
    const updateTime = () => {
      if (isPlaying) {
        const elapsed = (audioContext.currentTime - startPlayTime) * 1000;
        setCurrentTime(Math.min(time + elapsed, segment.end_ms - segment.start_ms));
        requestAnimationFrame(updateTime);
      }
    };
    requestAnimationFrame(updateTime);
  };

  const playAudioRange = (startTimeMs, endTimeMs) => {
    if (!audioContext) {
      console.log('Audio context not initialized');
      alert('Audio context not ready. Please wait a moment and try again.');
      return;
    }
    
    if (!audioBuffer) {
      console.log('Audio buffer not loaded');
      alert('Audio file not loaded. Please wait for the file to load or check if the segment has an audio file.');
      return;
    }

    // Stop any currently playing audio
    if (audioSource) {
      audioSource.stop();
      setAudioSource(null);
    }

    // Create a new audio source
    const source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    
    // Create gain node for volume control
    const gainNode = audioContext.createGain();
    gainNode.gain.value = volume / 100;
    
    // Connect audio graph
    source.connect(gainNode);
    gainNode.connect(audioContext.destination);

    // Calculate offset and duration in seconds (Web Audio API uses seconds)
    // Original logic - restore this first
    const offsetTime = (startTimeMs / 1000) + (segment.start_ms / 1000);
    const duration = (endTimeMs - startTimeMs) / 1000;
    
    console.log('Range playback calculation:', {
      segmentId: segment.id,
      segmentStartMs: segment.start_ms,
      segmentEndMs: segment.end_ms,
      audioBufferDuration: audioBuffer?.duration,
      rangeStartMs: startTimeMs,
      rangeEndMs: endTimeMs,
      offsetTime,
      playDuration: duration
    });

    // Play the selected range
    source.start(0, offsetTime, duration);
    
    setAudioSource(source);
    setIsPlaying(true);
    setCurrentTime(startTimeMs); // Keep in milliseconds for consistency

    // Handle playback end
    source.onended = () => {
      setIsPlaying(false);
      setAudioSource(null);
      setCurrentTime(startTimeMs); // Keep position at start of selection when done
    };

    // Update current time during playback for red playhead
    const startPlayTime = audioContext.currentTime;
    const updateTime = () => {
      if (isPlaying) {
        const elapsed = (audioContext.currentTime - startPlayTime) * 1000;
        const newTime = Math.min(startTimeMs + elapsed, endTimeMs);
        setCurrentTime(newTime);
        
        // Continue updating if still playing and within range
        if (newTime < endTimeMs) {
          requestAnimationFrame(updateTime);
        }
      }
    };
    requestAnimationFrame(updateTime);
  };

  const handlePlayPause = () => {
    if (!segment.file_path && !segment.background_music_id) {
      console.log('No audio source available for playback');
      alert('This segment does not have an audio source attached.');
      return;
    }
    
    if (!audioContext) {
      console.log('Audio context not ready');
      alert('Audio context not ready. Please wait a moment and try again.');
      return;
    }
    
    if (isPlaying) {
      // Pause/stop playback
      if (audioSource) {
        audioSource.stop();
        setAudioSource(null);
      }
      setIsPlaying(false);
    } else {
      if (!audioBuffer) {
        console.log('Audio buffer not loaded, attempting to load...');
        loadAudioBuffer().then(() => {
          // Try playing after buffer loads
          if (audioBuffer) {
            // Check if there's a selection to play
            if (selectedRange && waveformData) {
              handlePreviewSelection();
            } else {
              // Start from beginning when play button is clicked
              handlePlayFromPosition(0);
            }
          } else {
            alert('Failed to load audio file. Please check if the file exists.');
          }
        });
        return;
      }
      
      // Check if there's a selection to play
      if (selectedRange && waveformData) {
        handlePreviewSelection();
      } else {
        // Start playback from beginning (reset currentTime to 0)
        setCurrentTime(0);
        handlePlayFromPosition(0);
      }
    }
  };

  const handlePreviewSelection = () => {
    if (selectedRange && waveformData) {
      // waveformData.duration is in milliseconds, keep times in milliseconds for consistency
      const startTimeMs = (selectedRange.start / timelineWidth) * waveformData.duration;
      const endTimeMs = (selectedRange.end / timelineWidth) * waveformData.duration;
      playAudioRange(startTimeMs, endTimeMs);
    }
  };

  const handleCutSelection = async () => {
    if (!selectedRange || !waveformData) {
      console.log('Cut failed - missing data:', { selectedRange, waveformData: !!waveformData });
      return;
    }
    
    // waveformData.duration is in milliseconds (consistent from both mock and real data)
    const waveformDurationMs = waveformData.duration;
    const startTime = (selectedRange.start / timelineWidth) * waveformDurationMs;
    const endTime = (selectedRange.end / timelineWidth) * waveformDurationMs;
    const cutDuration = endTime - startTime;
    
    // Convert to milliseconds for consistency with segment timing
    const startTimeMs = startTime;
    const endTimeMs = endTime;
    const cutDurationMs = cutDuration;
    
    console.log('Cut selection calculation:', { 
      selectedRange: selectedRange,
      timelineWidth: timelineWidth,
      waveformDurationMs: waveformDurationMs,
      segmentDuration: segment.end_ms - segment.start_ms,
      startTime: startTime,
      endTime: endTime,
      cutDuration: cutDuration,
      startTimeMs: startTimeMs,
      endTimeMs: endTimeMs,
      cutDurationMs: cutDurationMs,
      cutPercentage: (cutDuration / waveformDurationMs) * 100
    });
    
    // Validate cut duration (in milliseconds for consistency)
    if (cutDuration <= 100) { // 100ms minimum
      console.log('Selected range is too small to cut:', cutDuration);
      return;
    }
    
    if (cutDuration >= waveformDurationMs * 0.95) {
      console.log('Cannot cut nearly the entire segment');
      return;
    }
    
    // Store cut range in milliseconds for later saving
    setCutRange({ start: startTimeMs, end: endTimeMs });
    
    // Clear selection after marking for cut
    setSelectedRange(null);
    
    // Show user that cut is prepared but not saved
    console.log('Cut prepared and will be applied on save:', `${(cutDurationMs/1000).toFixed(1)}s will be removed`);
  };

  const handleKeepSelection = async () => {
    if (!selectedRange || !waveformData) {
      console.log('Keep failed - missing data:', { selectedRange, waveformData: !!waveformData });
      return;
    }
    
    // waveformData.duration is in milliseconds (consistent from both mock and real data)
    const waveformDurationMs = waveformData.duration;
    const startTime = (selectedRange.start / timelineWidth) * waveformDurationMs;
    const endTime = (selectedRange.end / timelineWidth) * waveformDurationMs;
    const keepDuration = endTime - startTime;
    
    // Convert to milliseconds for consistency with segment timing
    const keepStartMs = startTime;
    const keepEndMs = endTime;
    const keepDurationMs = keepDuration;
    
    console.log('Keep selection calculation:', { 
      selectedRange: selectedRange,
      timelineWidth: timelineWidth,
      waveformDurationMs: waveformDurationMs,
      segmentDuration: segment.end_ms - segment.start_ms,
      keepStartMs: keepStartMs,
      keepEndMs: keepEndMs,
      keepDurationMs: keepDurationMs,
      keepPercentage: (keepDuration / waveformDurationMs) * 100
    });
    
    // Validate keep duration (in milliseconds for consistency)
    if (keepDuration <= 100) { // 100ms minimum
      console.log('Selected range is too small to keep:', keepDuration);
      return;
    }
    
    if (keepDuration >= waveformDurationMs * 0.95) {
      console.log('Selected range is nearly the entire segment, no significant change would be made');
      return;
    }
    
    // For keep operation, we set the new start and end times directly
    setCutRange({ 
      start: keepStartMs, 
      end: keepEndMs,
      isKeepOperation: true  // Flag to indicate this is a keep operation
    });
    
    // Clear selection after marking for keep
    setSelectedRange(null);
    
    // Show user that keep is prepared but not saved
    console.log('Keep prepared and will be applied on save:', `Only ${(keepDurationMs/1000).toFixed(1)}s will be kept`);
  };

  const handleSaveChanges = async () => {
    if (!cutRange) {
      console.log('Save called but no cutRange available');
      return;
    }
    
    console.log('Starting save process...');
    
    try {
      // Calculate the cut duration in milliseconds
      // cutRange is now in milliseconds (converted from waveform duration in seconds)
      const cutDurationMs = cutRange.end - cutRange.start;
      const currentDurationMs = segment.end_ms - segment.start_ms;
      
      let newDurationMs;
      if (cutRange.isKeepOperation) {
        // For keep operations, the new duration is the selected range
        newDurationMs = cutDurationMs;
      } else {
        // For cut operations, the new duration is what remains after cutting
        newDurationMs = currentDurationMs - cutDurationMs;
      }
      
      console.log('Save validation:', {
        cutRange,
        cutDurationMs,
        currentDurationMs,
        newDurationMs,
        isKeepOperation: cutRange.isKeepOperation,
        segment: { start_ms: segment.start_ms, end_ms: segment.end_ms },
        waveformDuration: waveformData?.duration
      });
      
      // Ensure we don't go below zero or too small duration (min 500ms)
      if (newDurationMs <= 500) {
        if (cutRange.isKeepOperation) {
          console.log(`Cannot keep selection. Selected duration is only ${newDurationMs.toFixed(0)}ms (minimum 500ms required)`);
        } else {
          const cutPercentage = ((cutDurationMs / currentDurationMs) * 100).toFixed(1);
          console.log(`Cannot cut ${cutPercentage}% of the segment. This would leave only ${newDurationMs.toFixed(0)}ms`);
        }
        return;
      }
      
      // Calculate cut position relative to segment (cutRange is now in ms)
      const cutStartMs = cutRange.start;
      const cutEndMs = cutRange.end;
      const segmentDurationMs = currentDurationMs;
      
      console.log('Cut analysis:', {
        cutStartMs,
        cutEndMs,
        cutDurationMs,
        segmentDurationMs,
        cutStartPosition: `${((cutStartMs / segmentDurationMs) * 100).toFixed(1)}%`,
        cutEndPosition: `${((cutEndMs / segmentDurationMs) * 100).toFixed(1)}%`,
        cutFromStart: cutStartMs <= segmentDurationMs * 0.2,
        cutFromEnd: cutEndMs >= segmentDurationMs * 0.8,
        cutFromMiddle: cutStartMs > segmentDurationMs * 0.2 && cutEndMs < segmentDurationMs * 0.8,
        originalSegment: {
          start_ms: segment.start_ms,
          end_ms: segment.end_ms,
          duration: segment.end_ms - segment.start_ms
        }
      });
      
      let updateData = {};
      
      // Check if this is a keep operation
      if (cutRange.isKeepOperation) {
        // Keep operation - keep only the selected range
        updateData = {
          start_ms: segment.start_ms + cutStartMs,
          end_ms: segment.start_ms + cutEndMs
        };
        console.log('Keep operation - new range:', updateData);
      } else {
        // Regular cut operation - determine cut strategy based on position
        if (cutStartMs <= segmentDurationMs * 0.2) {
        // Cut from beginning (first 20%) - advance start position
        updateData = {
          start_ms: segment.start_ms + cutDurationMs,
          end_ms: segment.end_ms // Keep original end
        };
        console.log('Cutting from beginning - advancing start_ms by', cutDurationMs);
      } else if (cutEndMs >= segmentDurationMs * 0.8) {
        // Cut from end (last 20%) - reduce end position  
        updateData = {
          start_ms: segment.start_ms, // Keep original start
          end_ms: segment.end_ms - cutDurationMs
        };
        console.log('Cutting from end - reducing end_ms by', cutDurationMs);
      } else {
        // Cut from middle (20%-80%) - ask user what to keep
        const keepStart = confirm(
          `Middle cut detected. Which part do you want to keep?\n\n` +
          `Click OK to keep the BEGINNING (0 to ${(cutStartMs/1000).toFixed(1)}s)\n` +
          `Click Cancel to keep the END (${(cutEndMs/1000).toFixed(1)}s to ${(segmentDurationMs/1000).toFixed(1)}s)`
        );
        
        if (keepStart) {
          // Keep beginning, remove from cut start to end
          updateData = {
            start_ms: segment.start_ms, // Keep original start
            end_ms: segment.start_ms + cutStartMs // End at cut start
          };
          console.log('Middle cut - keeping beginning, new end_ms:', segment.start_ms + cutStartMs);
        } else {
          // Keep end, remove from start to cut end
          updateData = {
            start_ms: segment.start_ms + cutEndMs, // Start after cut end
            end_ms: segment.end_ms // Keep original end
          };
          console.log('Middle cut - keeping end, new start_ms:', segment.start_ms + cutEndMs);
        }
        } // End of nested if-else-if-else chain
      } // End of regular cut operation
      
      console.log('About to make PATCH request to:', `${API_BASE}/segments/${segment.id}`, 'with data:', updateData);
      
      // Update the segment
      const updateResponse = await axios.patch(`${API_BASE}/segments/${segment.id}`, updateData);
      
      console.log('PATCH response received:', updateResponse.status, updateResponse.data);
      
      // Update local segment data immediately with response data
      const updatedSegment = updateResponse.data;
      console.log('Updated segment data:', {
        oldTiming: `${segment.start_ms}ms - ${segment.end_ms}ms`,
        newTiming: `${updatedSegment.start_ms}ms - ${updatedSegment.end_ms}ms`
      });
      
      console.log('Audio changes saved:', {
        originalDuration: currentDurationMs,
        cutDuration: cutDurationMs,
        newDuration: newDurationMs,
        updateData,
        updatedSegment: updatedSegment
      });
      
      // Reset editing state
      setIsEditing(false);
      setCutRange(null);
      setSelectedRange(null);
      
      // Clear audio buffer to force reload with updated timing
      setAudioBuffer(null);
      
      // Update parent first to refresh segment data
      onUpdate(updatedSegment);
      
      // Reload waveform and audio after a short delay
      setTimeout(() => {
        loadWaveformData();
        if (audioContext) {
          loadAudioBuffer();
        }
      }, 100);
      
      // Log success message with details
      if (cutRange.isKeepOperation) {
        console.log(`Keep applied successfully! Kept: ${(cutDurationMs/1000).toFixed(1)}s, New duration: ${(newDurationMs/1000).toFixed(1)}s, New range: ${updateData.start_ms}ms - ${updateData.end_ms}ms`);
      } else {
        const cutType = cutStartMs <= segmentDurationMs * 0.2 ? 'beginning' : 
                       cutEndMs >= segmentDurationMs * 0.8 ? 'end' : 'middle';
        console.log(`Cut applied successfully! Type: ${cutType} cut, Removed: ${(cutDurationMs/1000).toFixed(1)}s, New duration: ${(newDurationMs/1000).toFixed(1)}s, New range: ${updateData.start_ms}ms - ${updateData.end_ms}ms`);
      }
    } catch (error) {
      console.error('Failed to save changes:', error);
      if (error.response) {
        console.error('Error response:', error.response.status, error.response.data);
      } else if (error.request) {
        console.error('No response received:', error.request);
      } else {
        console.error('Error setting up request:', error.message);
      }
    }
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    
    // Check if right-clicking on a selection
    if (selectedRange && x >= selectedRange.start && x <= selectedRange.end) {
      setContextMenu({
        mouseX: e.clientX,
        mouseY: e.clientY,
        selection: selectedRange
      });
    }
  };

  const handleContextMenuClose = () => {
    setContextMenu(null);
  };

  const handleExtractRange = () => {
    if (contextMenu && contextMenu.selection) {
      // waveformData.duration is in milliseconds
      const startTime = (contextMenu.selection.start / timelineWidth) * waveformData.duration;
      const endTime = (contextMenu.selection.end / timelineWidth) * waveformData.duration;
      
      // Create new segment from selection
      console.log('Extract range:', startTime, 'to', endTime, '(milliseconds)');
      // Implementation would create a new segment
    }
    handleContextMenuClose();
  };

  const handleDeleteConfirm = () => {
    const segmentName = segment.name || `Segment ${segment.id}`;
    const duration = ((segment.end_ms - segment.start_ms) / 1000).toFixed(1);
    
    if (confirm(`Are you sure you want to delete "${segmentName}"?\n\nDuration: ${duration}s\nThis action cannot be undone.`)) {
      onDelete(segment.id);
    }
  };

  const handleVolumeChange = async (newVolume) => {
    setVolume(newVolume);
    
    try {
      const response = await axios.patch(`${API_BASE}/segments/${segment.id}`, {
        volume: newVolume
      });
      onUpdate(response.data);
    } catch (error) {
      console.error('Failed to update volume:', error);
    }
  };

  const handleBackgroundMusicChange = async (backgroundMusicId) => {
    try {
      const response = await axios.put(`${API_BASE}/segments/${segment.id}/background-music`, {
        background_music_id: backgroundMusicId || null
      });
      
      setSelectedBackgroundMusic(backgroundMusicId ? String(backgroundMusicId) : '');
      onUpdate(response.data.segment);
      
      console.log('Background music updated:', response.data);
    } catch (error) {
      console.error('Failed to update background music:', error);
      alert('Failed to update background music. Please try again.');
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('audio', file);

    try {
      const response = await axios.post(`${API_BASE}/segments/${segment.id}/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      
      console.log('File uploaded successfully:', response.data);
      // Immediately use the uploaded file without waiting for parent refresh
      const uploadedPath = response?.data?.filePath || null;
      if (uploadedPath) {
        setOverrideFilePath(uploadedPath);
      }
      onUpdate(); // Also refresh the segment data in the parent
      
      // Reload waveform and audio after upload
      setTimeout(() => {
        loadWaveformData();
        if (audioContext) {
          loadAudioBuffer();
        }
      }, 100);
      
    } catch (error) {
      console.error('Failed to upload file:', error);
      alert('Failed to upload audio file. Please try again.');
    } finally {
      setIsUploading(false);
      // Reset file input
      event.target.value = '';
    }
  };

    const handleRevertToOriginal = async () => {
    if (!confirm('Are you sure you want to revert to the original track audio? This will discard any custom audio uploaded for this segment.')) {
      return;
    }

    setIsUploading(true);
    try {
      const response = await axios.post(`${API_BASE}/segments/${segment.id}/revert`);
      
  console.log('Reverted to original:', response.data);
  // Clear any temporary override so fallback/track audio is used
  setOverrideFilePath(null);
  onUpdate(response.data);
      
      // Reload waveform and audio after revert
      setTimeout(() => {
        loadWaveformData();
        if (audioContext) {
          loadAudioBuffer();
        }
      }, 100);
      
    } catch (error) {
      console.error('Failed to revert:', error);
      alert('Failed to revert to original audio. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDenoisePreview = async () => {
    setIsDenoising(true);
    try {
      const response = await axios.post(`${API_BASE}/segments/${segment.id}/denoise/preview`, {
        prop_decrease: denoiseParams.propDecrease,
        stationary: denoiseParams.stationary
      });
      
      console.log('Denoise preview generated:', response.data);
      setPreviewAudio(response.data.preview_filename);
      
    } catch (error) {
      console.error('Failed to generate denoise preview:', error);
      alert('Failed to generate noise reduction preview. Please try again.');
    } finally {
      setIsDenoising(false);
    }
  };

  const handleDenoiseApply = async () => {
    setIsDenoising(true);
    try {
      const response = await axios.post(`${API_BASE}/segments/${segment.id}/denoise/apply`, {
        prop_decrease: denoiseParams.propDecrease,
        stationary: denoiseParams.stationary
      });
      
      console.log('Noise reduction applied:', response.data);
      onUpdate(response.data);
      setDenoiseDialog(false);
      setPreviewAudio(null);
      
      // Reload waveform and audio after denoise
      setTimeout(() => {
        loadWaveformData();
        if (audioContext) {
          loadAudioBuffer();
        }
      }, 100);
      
    } catch (error) {
      console.error('Failed to apply noise reduction:', error);
      alert('Failed to apply noise reduction. Please try again.');
    } finally {
      setIsDenoising(false);
    }
  };

  const playPreviewAudio = () => {
    if (previewAudio) {
      // Use the preview endpoint to serve the file
      const previewUrl = `${API_BASE}/preview/${previewAudio}`;
      const audio = new Audio(previewUrl);
      audio.play().catch(error => {
        console.error('Failed to play preview:', error);
        alert('Failed to play preview audio. Please check if the file was generated correctly.');
      });
    }
  };

  return (
    <Box sx={{ mb: 2, p: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}>
      {/* Segment Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, gap: 2 }}>
        <Chip 
          label={segment.segment_type} 
          size="small" 
          style={{ backgroundColor: getSegmentColor(segment.segment_type), color: 'white' }}
        />
        <Typography variant="body2">
          Timeline: {segment.timeline_start}ms - {segment.timeline_start + (segment.end_ms - segment.start_ms)}ms
          {cutRange && (
            <Typography component="span" variant="caption" color="warning.main" sx={{ ml: 1 }}>
              (Unsaved Changes)
            </Typography>
          )}
        </Typography>
        <Box sx={{ ml: 'auto', display: 'flex', gap: 1 }}>
          <IconButton 
            size="small" 
            onClick={handlePlayPause}
            disabled={(!segment.file_path && !segment.background_music_id) || isLoadingAudio}
            color={selectedRange ? "primary" : "default"}
            title={
              (!segment.file_path && !segment.background_music_id) ? "No audio source" :
              isLoadingAudio ? "Loading audio..." :
              isPlaying ? "Pause" : 
              selectedRange ? "Play Selection" : "Play"
            }
          >
            {isLoadingAudio ? (
              <Typography variant="caption">...</Typography>
            ) : isPlaying ? (
              <Pause />
            ) : (
              <PlayArrow />
            )}
          </IconButton>
          
          {segment.file_path && (
            <>
              <IconButton 
                size="small" 
                onClick={() => setIsEditing(!isEditing)}
                color={isEditing ? "primary" : "default"}
                title="Toggle Edit Mode"
              >
                <EditIcon />
              </IconButton>
              
              {isEditing && selectedRange && (
                <>
                  <IconButton 
                    size="small" 
                    onClick={handlePreviewSelection}
                    title="Preview Selection"
                  >
                    <PlayArrow />
                  </IconButton>
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <IconButton 
                      size="small" 
                      onClick={handleCutSelection}
                      title="Cut Selection (Remove selected portion)"
                      color="warning"
                    >
                      <CutIcon />
                    </IconButton>
                    <IconButton 
                      size="small" 
                      onClick={handleKeepSelection}
                      title="Keep Selection (Keep only selected portion)"
                      color="primary"
                    >
                      <CropIcon />
                    </IconButton>
                  </Box>
                </>
              )}
              
              {isEditing && cutRange && (
                <Typography variant="caption" color="warning.main" sx={{ mx: 1 }}>
                  Cut prepared - Click Save to apply
                </Typography>
              )}
              
              {isEditing && (
                <IconButton 
                  size="small" 
                  onClick={handleSaveChanges}
                  title={cutRange ? "Save Changes (Pending)" : "Save Changes"}
                  color={cutRange ? "error" : "success"}
                  disabled={!cutRange}
                >
                  <SaveIcon />
                </IconButton>
              )}
            </>
          )}
          
          {/* File Management Buttons */}
          <input
            type="file"
            accept="audio/*"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
            id={`upload-input-${segment.id}`}
          />
          <label htmlFor={`upload-input-${segment.id}`}>
            <IconButton 
              size="small" 
              component="span" 
              disabled={isUploading}
              title={isUploading ? "Uploading..." : "Reupload audio file"}
              color="primary"
            >
              <UploadIcon />
            </IconButton>
          </label>
          
          <IconButton 
            size="small" 
            onClick={handleRevertToOriginal}
            disabled={isUploading}
            title={isUploading ? "Processing..." : "Revert to original track audio"}
            color="secondary"
          >
            <RevertIcon />
          </IconButton>
          
          <IconButton 
            size="small" 
            onClick={() => setDenoiseDialog(true)}
            disabled={isUploading || !segment.file_path}
            title="Remove noise from audio"
            color="info"
          >
            <DenoiseIcon />
          </IconButton>
          
          <IconButton size="small" onClick={handleDeleteConfirm} title="Delete segment">
            <DeleteIcon />
          </IconButton>
        </Box>
      </Box>

      {/* Waveform Canvas Container */}
      <Box 
        sx={{ 
          position: 'relative', 
          width: timelineWidth, 
          height: height,
          border: 1,
          borderColor: 'divider',
          cursor: 'crosshair',
          opacity: isLoadingAudio ? 0.5 : 1,
          pointerEvents: isLoadingAudio ? 'none' : 'auto'
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
      >
        {isLoadingAudio && (
          <Box sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 10,
            backgroundColor: 'rgba(255, 255, 255, 0.9)',
            padding: 1,
            borderRadius: 1,
            textAlign: 'center'
          }}>
            <Typography variant="caption">Loading audio...</Typography>
          </Box>
        )}
        {/* Background waveform layer */}
        <canvas
          ref={canvasRef}
          width={timelineWidth}
          height={height}
          style={{ position: 'absolute', left: 0, top: 0, zIndex: 0 }}
        />
        
        {/* Selection overlay layer */}
        <canvas
          ref={overlayCanvasRef}
          width={timelineWidth}
          height={height}
          style={{ position: 'absolute', left: 0, top: 0, zIndex: 1 }}
        />
        
        {/* Interaction layer */}
        <canvas
          ref={interactionCanvasRef}
          width={timelineWidth}
          height={height}
          style={{ position: 'absolute', left: 0, top: 0, zIndex: 2 }}
        />
      </Box>

      {/* Volume Control */}
      <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 2 }}>
        <VolumeUp />
        <Slider
          value={volume}
          onChange={(e, newValue) => handleVolumeChange(newValue)}
          min={0}
          max={200}
          step={5}
          sx={{ flexGrow: 1 }}
          valueLabelDisplay="auto"
          valueLabelFormat={value => `${value}%`}
        />
        <Typography variant="body2" sx={{ minWidth: 50 }}>
          {volume}%
        </Typography>
      </Box>

      {/* Background Music Selection */}
      <Box sx={{ mt: 2 }}>
        <FormControl fullWidth size="small">
          <InputLabel>Background Music</InputLabel>
          <Select
            value={selectedBackgroundMusic}
            onChange={(e) => handleBackgroundMusicChange(e.target.value)}
            label="Background Music"
          >
            <MenuItem value="">
              <Typography color="textSecondary">No Background Music</Typography>
            </MenuItem>
            {backgroundMusicList.map((music) => (
              <MenuItem key={music.id} value={String(music.id)}>
                <Box>
                  <Typography variant="body2">{music.name}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {music.mood && `${music.mood} • `}
                    {music.genre && `${music.genre} • `}
                    {Math.round(music.duration_ms / 1000)}s
                  </Typography>
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        
        {segment.background_music && (
          <Box sx={{ mt: 1, p: 1, backgroundColor: 'action.hover', borderRadius: 1 }}>
            <Typography variant="caption" color="textSecondary">
              Current: {segment.background_music.name}
              {segment.background_music.mood && ` (${segment.background_music.mood})`}
            </Typography>
          </Box>
        )}
      </Box>

      {/* Context Menu */}
      <Menu
        open={Boolean(contextMenu)}
        onClose={handleContextMenuClose}
        anchorReference="anchorPosition"
        anchorPosition={
          contextMenu
            ? { top: contextMenu.mouseY, left: contextMenu.mouseX }
            : undefined
        }
      >
        <MenuItem onClick={() => handleRangeClick(contextMenu?.selection?.start || 0)}>
          Play This Clip
        </MenuItem>
        <MenuItem onClick={handleExtractRange}>
          Extract as New Segment
        </MenuItem>
        <MenuItem onClick={handleContextMenuClose}>
          Download Selection
        </MenuItem>
      </Menu>

      {/* Noise Reduction Dialog */}
      <Dialog 
        open={denoiseDialog} 
        onClose={() => setDenoiseDialog(false)} 
        maxWidth="sm" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Noise Reduction</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Typography gutterBottom>
              Noise Reduction Strength: {Math.round(denoiseParams.propDecrease * 100)}%
            </Typography>
            <Slider
              value={denoiseParams.propDecrease}
              onChange={(e, value) => setDenoiseParams(prev => ({ ...prev, propDecrease: value }))}
              min={0.1}
              max={1.0}
              step={0.1}
              valueLabelDisplay="auto"
              valueLabelFormat={value => `${Math.round(value * 100)}%`}
            />
            
            <FormControlLabel
              control={
                <Checkbox
                  checked={denoiseParams.stationary}
                  onChange={(e) => setDenoiseParams(prev => ({ ...prev, stationary: e.target.checked }))}
                />
              }
              label="Stationary noise (recommended for constant background noise)"
              sx={{ mt: 2 }}
            />
            
            {previewAudio && (
              <Box sx={{ mt: 2, p: 2, backgroundColor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="body2" gutterBottom>
                  Preview generated! Click to listen:
                </Typography>
                <Button
                  variant="outlined"
                  startIcon={<PlayArrow />}
                  onClick={playPreviewAudio}
                  size="small"
                >
                  Play Preview
                </Button>
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDenoiseDialog(false)} disabled={isDenoising}>
            Cancel
          </Button>
          <Button 
            onClick={handleDenoisePreview} 
            disabled={isDenoising}
            variant="outlined"
          >
            {isDenoising ? 'Generating...' : 'Preview'}
          </Button>
          <Button 
            onClick={handleDenoiseApply} 
            disabled={isDenoising}
            variant="contained"
            color="primary"
          >
            {isDenoising ? 'Applying...' : 'Apply & Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default WaveformEditor;