import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Typography, Box, Button, Slider, Select, MenuItem, FormControl, InputLabel, IconButton, CircularProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, Paper, Grid, Tooltip, Chip
} from '@mui/material';
import {
  PlayArrow as PlayIcon,
  Pause as PauseIcon,
  Stop as StopIcon,
  Add as AddIcon,
  MusicNote as MusicIcon,
  VolumeUp as VoiceIcon,
  GraphicEq as EffectIcon,
  Loop as LoopIcon,
  Edit as EditIcon
} from '@mui/icons-material';
import WaveformEditor from './WaveformEditor';
import SegmentEditor from './SegmentEditor';
import axios from 'axios';

const API_BASE = '/api';

const TimelineEditor = ({ trackGroup, onUpdate }) => {
  const [segments, setSegments] = useState([]);
  const [timelineLength, setTimelineLength] = useState(30000); // 30 seconds default
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [newSegmentType, setNewSegmentType] = useState('voice');
  const [segmentEditorOpen, setSegmentEditorOpen] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState(null);
  const [selectedSegment, setSelectedSegment] = useState(null);
  const [isDraggingSegment, setIsDraggingSegment] = useState(false);
  const [draggedSegmentId, setDraggedSegmentId] = useState(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragPosition, setDragPosition] = useState(null); // Temporary position during drag
  
  // Timeline playback state
  const [timelineAudio, setTimelineAudio] = useState(null);
  const [timelineCompositionPath, setTimelineCompositionPath] = useState(null);
  const [isComposing, setIsComposing] = useState(false);
  const [compositionNeedsUpdate, setCompositionNeedsUpdate] = useState(true);
  
  const timelineRef = useRef(null);
  const canvasRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const dragPositionRef = useRef(null); // Use ref to persist across re-renders
  const TIMELINE_WIDTH = 2000; // Increased for horizontal scrolling
  const TRACK_HEIGHT = 80;
  const HEADER_HEIGHT = 40;

  // Load segments whenever the group changes OR its tracks list changes
  useEffect(() => {
    loadAllSegments();
  }, [trackGroup.id, trackGroup.tracks]);

  useEffect(() => {
    // Temporarily disable frequent redraws to test performance
    // Only redraw when really necessary
    if (isDraggingSegment) {
      // Only redraw during drag operations
      const timeoutId = setTimeout(() => {
        drawTimeline();
      }, 16); // ~60fps max
      
      return () => clearTimeout(timeoutId);
    } else {
      // For non-drag updates, use a longer delay
      const timeoutId = setTimeout(() => {
        drawTimeline();
      }, 100);
      
      return () => clearTimeout(timeoutId);
    }
  }, [segments, currentTime, selectedSegment, timelineLength, isDraggingSegment, dragPosition]);

  // Invalidate composition when segments change (audio or volume changes)
  useEffect(() => {
    if (segments.length > 0) {
      setCompositionNeedsUpdate(true);
      setTimelineCompositionPath(null);
    }
  }, [segments]);

  const loadAllSegments = useCallback(async () => {
    try {
      const allSegments = [];
      let maxTimelineEnd = 0;

      for (const track of trackGroup.tracks || []) {
        const response = await axios.get(`${API_BASE}/tracks/${track.id}/segments`);
        const trackSegments = response.data.map(seg => ({
          ...seg,
          track: track
        }));
        allSegments.push(...trackSegments);

        // Calculate maximum timeline length needed
        trackSegments.forEach(seg => {
          const segmentEnd = seg.timeline_start + (seg.end_ms - seg.start_ms);
          maxTimelineEnd = Math.max(maxTimelineEnd, segmentEnd);
        });
      }

      setSegments(allSegments);
      
      // Auto-adjust timeline length
      if (maxTimelineEnd > 0) {
        setTimelineLength(Math.max(maxTimelineEnd + 5000, timelineLength));
      }
    } catch (error) {
      console.error('Failed to load segments:', error);
    }
  }, [trackGroup.tracks]); // Dependencies for useCallback

  const loadAllSegmentsAndInvalidateComposition = async () => {
    await loadAllSegments();
    
    // Mark composition as needing update when segments are modified
    setCompositionNeedsUpdate(true);
    setTimelineCompositionPath(null);
  };

  // Canvas drawing functions
  const drawTimeline = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const width = TIMELINE_WIDTH;
    const height = (trackGroup.tracks?.length || 0) * TRACK_HEIGHT + HEADER_HEIGHT;
    
    // Only resize canvas if dimensions changed
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Draw time grid
    drawTimeGrid(ctx, width, height);

    // Draw tracks
    drawTracks(ctx, width, height);

    // Draw segments
    drawSegments(ctx);

    // Draw playhead
    drawPlayhead(ctx, height);
  }, [segments, currentTime, selectedSegment, timelineLength, isDraggingSegment, dragPosition, trackGroup.tracks]);

  const drawTimeGrid = (ctx, width, height) => {
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;

    // Draw time markers every 5 seconds
    const timeStep = 5000; // 5 seconds in ms
    const pixelsPerMs = width / timelineLength;

    for (let time = 0; time <= timelineLength; time += timeStep) {
      const x = time * pixelsPerMs;
      
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      // Draw time labels
      ctx.fillStyle = '#666';
      ctx.font = '10px Arial';
      ctx.fillText(`${(time / 1000).toFixed(0)}s`, x + 2, 15);
    }
  };

  const drawTracks = (ctx, width, height) => {
    if (!trackGroup.tracks) return;

    trackGroup.tracks.forEach((track, index) => {
      const y = HEADER_HEIGHT + index * TRACK_HEIGHT;
      
      // Track background
      ctx.fillStyle = index % 2 === 0 ? '#f8f9fa' : '#ffffff';
      ctx.fillRect(0, y, width, TRACK_HEIGHT);

      // Track border
      ctx.strokeStyle = '#ddd';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, y, width, TRACK_HEIGHT);

      // Track label
      ctx.fillStyle = '#333';
      ctx.font = 'bold 12px Arial';
      ctx.fillText(track.name, 10, y + 20);
    });
  };

  const drawSegments = (ctx) => {
    const pixelsPerMs = TIMELINE_WIDTH / timelineLength;

    segments.forEach(segment => {
      const trackIndex = trackGroup.tracks?.findIndex(t => t.id === segment.track.id) || 0;
      
      // Use temporary drag position if this segment is being dragged
      const isDragging = isDraggingSegment && draggedSegmentId === segment.id;
      const dragPos = dragPosition !== null ? dragPosition : dragPositionRef.current;
      const timelineStart = isDragging && dragPos !== null ? dragPos : segment.timeline_start;
      
      const x = timelineStart * pixelsPerMs;
      const width = (segment.end_ms - segment.start_ms) * pixelsPerMs;
      const y = HEADER_HEIGHT + trackIndex * TRACK_HEIGHT + 25;
      const height = TRACK_HEIGHT - 50;

      // Segment background
      const isSelected = selectedSegment?.id === segment.id;
      
      if (isDragging) {
        ctx.fillStyle = '#ff9800'; // Orange for dragging
      } else if (isSelected) {
        ctx.fillStyle = '#1976d2'; // Blue for selected
      } else {
        ctx.fillStyle = getSegmentColor(segment.segment_type);
      }
      
      ctx.fillRect(x, y, width, height);

      // Segment border
      ctx.strokeStyle = isDragging ? '#f57c00' : (isSelected ? '#0d47a1' : '#333');
      ctx.lineWidth = (isDragging || isSelected) ? 2 : 1;
      ctx.strokeRect(x, y, width, height);

      // Segment label
      ctx.fillStyle = '#fff';
      ctx.font = '10px Arial';
      const text = segment.file_path ? segment.file_path.split('/').pop() : `${segment.segment_type}`;
      ctx.fillText(text, x + 5, y + height/2 + 3);
    });
  };

  const drawPlayhead = (ctx, height) => {
    const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
    const x = currentTime * pixelsPerMs;

    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  };

  // Handle canvas mouse events
  const handleCanvasMouseDown = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Check if clicking on a segment
    const clickedSegment = getSegmentAtPosition(x, y);
    
    if (clickedSegment) {
      setSelectedSegment(clickedSegment);
      setIsDraggingSegment(true);
      setDraggedSegmentId(clickedSegment.id);
      setDragPosition(null); // Clear any previous drag position
      dragPositionRef.current = null; // Clear ref as well
      
      // Calculate offset from click position to segment start
      const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
      const segmentStartX = clickedSegment.timeline_start * pixelsPerMs;
      setDragOffset(x - segmentStartX);
      
      // Add event listeners for drag
      document.addEventListener('mousemove', handleCanvasMouseMove);
      document.addEventListener('mouseup', handleCanvasMouseUp);
    } else {
      setSelectedSegment(null);
      
      // Handle timeline click for new segment creation (if shift+click)
      if (e.shiftKey) {
        const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
        const timelinePosition = x / pixelsPerMs;
        
        // Find which track was clicked
        const trackIndex = Math.floor((y - HEADER_HEIGHT) / TRACK_HEIGHT);
        if (trackIndex >= 0 && trackIndex < (trackGroup.tracks?.length || 0)) {
          const track = trackGroup.tracks[trackIndex];
          setSelectedTrack(track);
          createNewSegment(timelinePosition);
        }
      } else {
        // Set playhead position
        const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
        const timelinePosition = x / pixelsPerMs;
        setCurrentTime(timelinePosition);
      }
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!isDraggingSegment || !draggedSegmentId) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
    
    // Calculate new absolute position
    const newTimelineStart = Math.max(0, (x - dragOffset) / pixelsPerMs);

    // Store temporary drag position (don't modify segments array during drag)
    setDragPosition(newTimelineStart);
    dragPositionRef.current = newTimelineStart; // Also store in ref
  };

  const handleCanvasMouseUp = async () => {
    if (!isDraggingSegment || !draggedSegmentId) return;

    // Save the final position to database
    const draggedSegment = segments.find(s => s.id === draggedSegmentId);
    
    // Use drag position from ref first, then state, then segment position
    const finalPosition = dragPositionRef.current !== null ? dragPositionRef.current : 
                         (dragPosition !== null ? dragPosition : draggedSegment?.timeline_start || 0);
    
    if (draggedSegment) {
      try {
        const response = await axios.patch(`${API_BASE}/segments/${draggedSegment.id}`, {
          timeline_start: Math.round(finalPosition)
        });
        
        // Update the local state with the confirmed position from the server
        setSegments(prev => prev.map(s => 
          s.id === draggedSegmentId 
            ? { ...s, timeline_start: response.data.timeline_start }
            : s
        ));
        
      } catch (error) {
        console.error('Failed to update segment position:', error);
        loadAllSegments(); // Only reload on error to revert changes
      }
    }

    setIsDraggingSegment(false);
    setDraggedSegmentId(null);
    setDragOffset(0);
    setDragPosition(null); // Clear temporary drag position
    dragPositionRef.current = null; // Clear ref as well

    document.removeEventListener('mousemove', handleCanvasMouseMove);
    document.removeEventListener('mouseup', handleCanvasMouseUp);
  };

  const getSegmentAtPosition = (x, y) => {
    const pixelsPerMs = TIMELINE_WIDTH / timelineLength;
    
    return segments.find(segment => {
      const trackIndex = trackGroup.tracks?.findIndex(t => t.id === segment.track.id) || 0;
      const segX = segment.timeline_start * pixelsPerMs;
      const segWidth = (segment.end_ms - segment.start_ms) * pixelsPerMs;
      const segY = HEADER_HEIGHT + trackIndex * TRACK_HEIGHT + 25;
      const segHeight = TRACK_HEIGHT - 50;

      return x >= segX && x <= segX + segWidth && y >= segY && y <= segY + segHeight;
    });
  };



  const createNewSegment = async (timelinePosition) => {
    if (!selectedTrack) return;

    try {
      const newSegment = {
        start_ms: 0,
        end_ms: 5000, // Default 5 second segment
        timeline_start: timelinePosition,
        segment_type: newSegmentType,
        volume: newSegmentType === 'background' ? 50 : 100,
        is_looped: newSegmentType === 'background' ? 1 : 0
      };

      // selectedTrack is an object; use its id for API URL
      await axios.post(`${API_BASE}/tracks/${selectedTrack.id}/segments`, newSegment);
      loadAllSegments();
      onUpdate();
    } catch (error) {
      console.error('Failed to create segment:', error);
    }
  };

  const deleteSegment = async (segmentId) => {
    try {
      await axios.delete(`${API_BASE}/segments/${segmentId}`);
      loadAllSegmentsAndInvalidateComposition();
      onUpdate();
    } catch (error) {
      console.error('Failed to delete segment:', error);
    }
  };

  const updateSegmentPosition = async (segmentId, newTimelineStart) => {
    try {
      await axios.patch(`${API_BASE}/segments/${segmentId}`, {
        timeline_start: newTimelineStart
      });
      loadAllSegmentsAndInvalidateComposition();
    } catch (error) {
      console.error('Failed to update segment position:', error);
    }
  };

  const composeTrackGroup = async () => {
    try {
      console.log(`Generate Mix: Making request to: ${API_BASE}/track-groups/${trackGroup.id}/compose`);
      const response = await axios.post(`${API_BASE}/track-groups/${trackGroup.id}/compose`);

      // Use returned path and trigger a browser download via static files mount
      const outPath = response.data?.output || response.data?.file_path;
      if (outPath) {
        const directUrl = `${API_BASE}/files/${outPath}?v=${Date.now()}`;
        const a = document.createElement('a');
        a.href = directUrl;
        a.download = `${trackGroup.name}_composition.${(outPath.split('.').pop() || 'mp3')}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      console.log('Composition completed:', response.data);
    } catch (error) {
      console.error('Failed to compose track group:', error);
      console.error('Generate Mix Error response:', error.response?.data);
      console.error('Generate Mix Track Group ID:', trackGroup.id);
      alert(`Generate Mix failed: ${error.response?.data?.error || error.message}`);
    }
  };

  const formatTime = (ms) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handleTimelinePlay = async () => {
    if (isPlaying) {
      // Stop playback
      if (timelineAudio) {
        timelineAudio.pause();
        timelineAudio.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      return;
    }

    // Start playback - compose if needed or if composition needs update
    if (!timelineCompositionPath || compositionNeedsUpdate) {
      setIsComposing(true);
      
      // Stop any currently playing audio first
      if (timelineAudio) {
        timelineAudio.pause();
        timelineAudio.currentTime = 0;
        setTimelineAudio(null);
      }
      
      try {
        console.log('Regenerating composition due to audio or volume changes');
        console.log('Current segments for composition:', segments.map(s => ({
          id: s.id,
          volume: s.volume,
          segment_type: s.segment_type,
          file_path: s.file_path
        })));
        
        // Clear any existing composition path to force fresh generation
        setTimelineCompositionPath(null);
        
        console.log(`Making request to: ${API_BASE}/track-groups/${trackGroup.id}/compose`);
  const response = await axios.post(`${API_BASE}/track-groups/${trackGroup.id}/compose`);
        console.log('Composition response:', response.data);
        
  const newCompositionPath = response.data?.output || response.data?.file_path;
        setTimelineCompositionPath(newCompositionPath);
        setCompositionNeedsUpdate(false);
        
        // Start playing the freshly composed audio
        await playComposedAudio(newCompositionPath);
      } catch (error) {
        console.error('Failed to compose audio:', error);
        console.error('Error response:', error.response?.data);
        console.error('Track Group ID:', trackGroup.id);
        alert(`Failed to compose audio for playback: ${error.response?.data?.error || error.message}`);
        setIsComposing(false);
        return;
      }
      setIsComposing(false);
    } else {
      // Play existing composition
      console.log('Playing existing composition:', timelineCompositionPath);
      await playComposedAudio(timelineCompositionPath);
    }
  };

  const playComposedAudio = async (filePath) => {
    try {
      // Create audio URL for the composed file with cache-busting parameter
      const timestamp = Date.now();
      // Served by static mount at /api/files; the returned filePath is relative like 'uploads/...'
      const audioUrl = `${API_BASE}/files/${filePath}?v=${timestamp}`;
      
      console.log('Playing composed audio from URL:', audioUrl);
      
      // Create a fresh Audio element to avoid any caching issues
      const audio = new Audio();
      audio.preload = 'none'; // Don't preload to ensure fresh fetch
      audio.src = audioUrl;
      
      setTimelineAudio(audio);
      
      // Handle audio events
      audio.addEventListener('timeupdate', () => {
        setCurrentTime(audio.currentTime * 1000); // Convert to milliseconds
      });
      
      audio.addEventListener('ended', () => {
        setIsPlaying(false);
        setCurrentTime(0);
        setTimelineAudio(null);
      });
      
      audio.addEventListener('error', (e) => {
        console.error('Timeline audio error:', e);
        alert('Failed to play composed audio. Check if the file exists.');
        setIsPlaying(false);
      });
      
      await audio.play();
      setIsPlaying(true);
    } catch (error) {
      console.error('Failed to play composed audio:', error);
      alert('Failed to play audio');
      setIsPlaying(false);
    }
  };

  const handleTimelineStop = () => {
    if (timelineAudio) {
      timelineAudio.pause();
      timelineAudio.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const openSegmentEditor = (trackId) => {
    setEditingTrackId(trackId);
    setSegmentEditorOpen(true);
  };

  const closeSegmentEditor = () => {
    setSegmentEditorOpen(false);
    setEditingTrackId(null);
    loadAllSegments(); // Refresh segments after editing
  };

  const getSegmentColor = (type, alpha = 0.7) => {
    const colors = {
      voice: `rgba(76, 175, 80, ${alpha})`,
      background: `rgba(33, 150, 243, ${alpha})`,
      effect: `rgba(255, 152, 0, ${alpha})`
    };
    return colors[type] || `rgba(158, 158, 158, ${alpha})`;
  };

  return (
    <Box>
      {/* Timeline Controls */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Tooltip title={
                isComposing ? "Generating composition..." :
                compositionNeedsUpdate ? "Play (will regenerate mix due to changes)" :
                isPlaying ? "Pause" : "Play composition"
              }>
                <IconButton onClick={handleTimelinePlay} disabled={isComposing}>
                  {isComposing ? <CircularProgress size={20} /> : 
                   isPlaying ? <PauseIcon /> : <PlayIcon />}
                </IconButton>
              </Tooltip>
              <IconButton onClick={handleTimelineStop} disabled={isComposing}>
                <StopIcon />
              </IconButton>
            </Box>
          </Grid>
          
          <Grid item xs>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2">
                Timeline: {formatTime(currentTime)} / {formatTime(timelineLength)}
              </Typography>
              {compositionNeedsUpdate && (
                <Chip 
                  label="Mix needs update" 
                  size="small" 
                  color="warning" 
                  variant="outlined"
                  title="Audio or volume changes detected - mix will be regenerated on play"
                />
              )}
            </Box>
          </Grid>
          
          <Grid item>
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>Track</InputLabel>
              <Select
                value={selectedTrack ? String(selectedTrack.id) : ''}
                onChange={(e) => {
                  const trackId = e.target.value;
                  const track = trackGroup.tracks?.find(t => String(t.id) === trackId);
                  setSelectedTrack(track || null);
                }}
                label="Track"
              >
                {(trackGroup.tracks || []).map(track => (
                  <MenuItem key={track.id} value={String(track.id)}>
                    {track.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          
          <Grid item>
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>Type</InputLabel>
              <Select
                value={newSegmentType}
                onChange={(e) => setNewSegmentType(e.target.value)}
                label="Type"
              >
                <MenuItem value="voice">Voice</MenuItem>
                <MenuItem value="background">Background</MenuItem>
                <MenuItem value="effect">Effect</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          
          <Grid item>
            <Button
              variant="contained"
              startIcon={<MusicIcon />}
              onClick={composeTrackGroup}
              disabled={segments.length === 0}
            >
              Generate Mix
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Canvas Timeline Visualization */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>
          Timeline Editor
        </Typography>
        
        <Typography variant="body2" color="textSecondary" gutterBottom>
          Click segment to select • Drag to move • Shift+Click to add {newSegmentType} segment at timeline position • Click empty area to set playhead
        </Typography>

        {/* Scrollable Timeline Container */}
        <Box 
          ref={scrollContainerRef}
          sx={{ 
            width: '100%', 
            overflowX: 'auto', 
            overflowY: 'hidden',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1
          }}
        >
          <canvas
            ref={canvasRef}
            onMouseDown={handleCanvasMouseDown}
            style={{
              display: 'block',
              cursor: isDraggingSegment ? 'grabbing' : 'crosshair'
            }}
          />
        </Box>

        {/* Track Legend */}
        <Box sx={{ mt: 2, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          {(trackGroup.tracks || []).map((track, index) => (
            <Box key={track.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="caption" sx={{ minWidth: 100 }}>
                {track.name}
              </Typography>
              <Chip 
                size="small" 
                label={`${segments.filter(s => s.track.id === track.id).length} segments`}
              />
              <Button
                size="small"
                variant="outlined"
                startIcon={<EditIcon />}
                onClick={() => openSegmentEditor(track.id)}
              >
                Edit
              </Button>
            </Box>
          ))}
        </Box>
      </Paper>

      {/* Selected Segment Editor */}
      {selectedSegment ? (
        <Box>
          <Typography variant="h6" gutterBottom>
            Segment Details
          </Typography>
          <Paper sx={{ p: 2, mb: 2, border: 2, borderColor: 'primary.main' }}>
            <Typography variant="subtitle1" gutterBottom>
              Selected: {selectedSegment.segment_type} on {selectedSegment.track.name}
            </Typography>
            <WaveformEditor
              key={selectedSegment.id}
              segment={selectedSegment}
              onUpdate={async (updatedSegmentData) => {
                await loadAllSegmentsAndInvalidateComposition();
                
                // If updated segment data is provided, use it immediately
                if (updatedSegmentData) {
                  const updatedSegment = {
                    ...updatedSegmentData,
                    track: selectedSegment.track // Keep track reference
                  };
                  setSelectedSegment(updatedSegment);
                  console.log('Updated selected segment with provided data:', updatedSegment);
                } else {
                  // Fallback to finding in segments array (for other types of updates)
                  const updatedSegment = segments.find(s => s.id === selectedSegment.id);
                  if (updatedSegment) {
                    setSelectedSegment(updatedSegment);
                  }
                }
              }}
              onDelete={(segmentId) => {
                deleteSegment(segmentId);
                setSelectedSegment(null);
              }}
              timelineWidth={800}
            />
          </Paper>
        </Box>
      ) : (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          <Typography variant="h6" color="textSecondary" gutterBottom>
            No Segment Selected
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Click on a segment in the timeline above to view and edit its details.
            {segments.length === 0 && " Shift+Click on the timeline to create your first segment."}
          </Typography>
        </Paper>
      )}

      {/* Segment Editor Dialog */}
      <Dialog
        open={segmentEditorOpen}
        onClose={closeSegmentEditor}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>
          <Box>
            Edit Segments
            {editingTrackId && (
              <Typography variant="subtitle2" color="textSecondary" component="div">
                Track: {trackGroup.tracks?.find(t => t.id === editingTrackId)?.name}
              </Typography>
            )}
          </Box>
        </DialogTitle>
        <DialogContent>
          {editingTrackId && (
            <SegmentEditor
              trackId={editingTrackId}
              onUpdate={loadAllSegmentsAndInvalidateComposition}
              onClose={closeSegmentEditor}
            />
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default React.memo(TimelineEditor);