import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  Grid,
  Card,
  CardContent,
  FormControl,
  Select,
  MenuItem,
  InputLabel,
  TextField,
  Slider,
  Chip,
  IconButton,
  LinearProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions
} from '@mui/material';
import {
  Mic as MicIcon,
  Stop as StopIcon,
  PlayArrow as PlayIcon,
  Pause as PauseIcon,
  Upload as UploadIcon,
  Delete as DeleteIcon,
  VolumeUp as VolumeIcon,
  MusicNote as MusicIcon,
  GraphicEq as EffectIcon,
  Loop as LoopIcon,
  BlurOn as FadeIcon
} from '@mui/icons-material';
import { ReactMediaRecorder } from 'react-media-recorder';
import axios from 'axios';

const API_BASE = '/api';

const SegmentEditor = ({ trackId, onUpdate, onClose }) => {
  const [segments, setSegments] = useState([]);
  const [newSegment, setNewSegment] = useState({
    segment_type: 'voice',
    timeline_start: 0,
    start_ms: 0,
    end_ms: 5000,
    volume: 100,
    is_looped: false,
    fade_in_ms: 0,
    fade_out_ms: 0
  });
  const [uploadDialog, setUploadDialog] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadingSegment, setUploadingSegment] = useState(null);
  const [uploadTargetSegment, setUploadTargetSegment] = useState(null);
  const [playingSegment, setPlayingSegment] = useState(null);
  
  const fileInputRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    loadSegments();
  }, [trackId]);

  const loadSegments = async () => {
    try {
      const response = await axios.get(`${API_BASE}/tracks/${trackId}/segments`);
      setSegments(response.data);
    } catch (error) {
      console.error('Failed to load segments:', error);
    }
  };

  const createSegment = async () => {
    try {
      await axios.post(`${API_BASE}/tracks/${trackId}/segments`, newSegment);
      loadSegments();
      onUpdate();
      
      // Reset form
      setNewSegment({
        segment_type: 'voice',
        timeline_start: 0,
        start_ms: 0,
        end_ms: 5000,
        volume: 100,
        is_looped: false,
        fade_in_ms: 0,
        fade_out_ms: 0
      });
    } catch (error) {
      console.error('Failed to create segment:', error);
    }
  };

  const deleteSegment = async (segmentId) => {
    try {
      await axios.delete(`${API_BASE}/segments/${segmentId}`);
      loadSegments();
      onUpdate();
    } catch (error) {
      console.error('Failed to delete segment:', error);
    }
  };

  const updateSegment = async (segmentId, updates) => {
    try {
      console.log('Updating segment', segmentId, 'with:', updates);
      const response = await axios.patch(`${API_BASE}/segments/${segmentId}`, updates);
      console.log('Segment update response:', response.data);
      loadSegments();
      onUpdate();
    } catch (error) {
      console.error('Failed to update segment:', error);
    }
  };

  const handleFileSelect = (event, segmentId) => {
    const file = event.target.files[0];
    if (file && (file.type.startsWith('audio/') || file.type === 'video/webm')) {
      setSelectedFile(file);
      setUploadTargetSegment(segmentId);
      setUploadDialog(true);
    } else {
      alert('Please select a valid audio file (MP3, WAV, OGG, etc.)');
    }
  };

  const uploadAudioFile = async (segmentId) => {
    if (!selectedFile) return;

    setUploadingSegment(segmentId);
    try {
      const timestamp = Date.now();
      const fileExtension = selectedFile.name.split('.').pop();
      const filename = `uploaded_${timestamp}.${fileExtension}`;
      
      const formData = new FormData();
      // Rename the file to match what we'll store in the database
      formData.append('audio', selectedFile, filename);

      const response = await axios.post(`${API_BASE}/tracks/${trackId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      // Prefer the server-returned filePath (e.g., "uploads/track_<id>_<ts>.wav" or "uploads/uploaded_<ts>.<ext>")
      const serverPath = response?.data?.filePath || null;
      await updateSegment(segmentId, {
        file_path: serverPath || filename
      });
      
      console.log('Audio uploaded successfully:', filename);
      setSelectedFile(null);
      setUploadDialog(false);
    } catch (error) {
      console.error('Failed to upload audio:', error);
      alert('Failed to upload audio file. Please try again.');
    } finally {
      setUploadingSegment(null);
    }
  };

  const handleRecordingComplete = async (segmentId, audioBlob) => {
    setUploadingSegment(segmentId);
    try {
      const timestamp = Date.now();
      const filename = `recording_${timestamp}.wav`;
      
      const formData = new FormData();
      formData.append('audio', audioBlob, filename);

      const response = await axios.post(`${API_BASE}/tracks/${trackId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      // Prefer the server-returned filePath (relative path under uploads)
      const serverPath = response?.data?.filePath || null;
      await updateSegment(segmentId, {
        file_path: serverPath || filename
      });
      
      console.log('Recording uploaded successfully:', filename);
    } catch (error) {
      console.error('Failed to upload recording:', error);
    } finally {
      setUploadingSegment(null);
    }
  };

  const getSegmentIcon = (type) => {
    switch (type) {
      case 'voice': return <MicIcon />;
      case 'background': return <MusicIcon />;
      case 'effect': return <EffectIcon />;
      default: return <MicIcon />;
    }
  };

  const getSegmentColor = (type) => {
    switch (type) {
      case 'voice': return 'success';
      case 'background': return 'primary';
      case 'effect': return 'warning';
      default: return 'default';
    }
  };

  const formatTime = (ms) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handlePlayPause = async (segment) => {
    if (playingSegment === segment.id) {
      // Stop playing
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setPlayingSegment(null);
    } else {
      // Start playing
      if (segment.file_path) {
        const audioUrl = `${API_BASE}/segments/${segment.id}/audio`;
        console.log('Attempting to play audio from:', audioUrl);
        
        // First, test if the URL is accessible
        try {
          const response = await fetch(audioUrl, { method: 'HEAD' });
          if (!response.ok) {
            console.error('Audio URL not accessible:', response.status, response.statusText);
            alert(`Audio file not accessible: ${response.status} ${response.statusText}`);
            return;
          }
          console.log('Audio URL is accessible, content type:', response.headers.get('content-type'));
        } catch (error) {
          console.error('Failed to check audio URL:', error);
          alert(`Failed to access audio URL: ${error.message}`);
          return;
        }
        
        if (audioRef.current) {
          audioRef.current.src = audioUrl;
          audioRef.current.load(); // Force reload
          audioRef.current.play().catch(error => {
            console.error('Audio play failed:', error);
            console.error('Audio URL:', audioUrl);
            console.error('Segment details:', segment);
            alert(`Failed to play audio: ${error.message}. Check console for details.`);
          });
        } else {
          const audio = new Audio(audioUrl);
          audioRef.current = audio;
          
          // Add error event listener
          audio.addEventListener('error', (e) => {
            console.error('Audio loading error:', e);
            console.error('Audio URL:', audioUrl);
            console.error('Error code:', audio.error?.code);
            console.error('Error message:', audio.error?.message);
            alert(`Audio loading failed. URL: ${audioUrl}`);
          });
          
          audio.play().catch(error => {
            console.error('Audio play failed:', error);
            alert(`Failed to play audio: ${error.message}`);
          });
        }
        
        setPlayingSegment(segment.id);
        
        // Handle audio end
        if (audioRef.current) {
          audioRef.current.onended = () => {
            setPlayingSegment(null);
          };
        }
      } else {
        alert('No audio file associated with this segment');
      }
    }
  };

  return (
    <Box sx={{ p: 2 }}>
      {/* Create New Segment */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Create New Segment
        </Typography>
        
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} sm={3}>
            <FormControl fullWidth size="small">
              <InputLabel>Type</InputLabel>
              <Select
                value={newSegment.segment_type}
                onChange={(e) => setNewSegment({...newSegment, segment_type: e.target.value})}
                label="Type"
              >
                <MenuItem value="voice">Voice Recording</MenuItem>
                <MenuItem value="background">Background Music</MenuItem>
                <MenuItem value="effect">Sound Effect</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          
          <Grid item xs={12} sm={3}>
            <TextField
              label="Timeline Start (ms)"
              type="number"
              size="small"
              fullWidth
              value={newSegment.timeline_start}
              onChange={(e) => setNewSegment({...newSegment, timeline_start: parseInt(e.target.value) || 0})}
            />
          </Grid>
          
          <Grid item xs={12} sm={2}>
            <TextField
              label="Duration (ms)"
              type="number"
              size="small"
              fullWidth
              value={newSegment.end_ms - newSegment.start_ms}
              onChange={(e) => setNewSegment({...newSegment, end_ms: newSegment.start_ms + (parseInt(e.target.value) || 5000)})}
            />
          </Grid>
          
          <Grid item xs={12} sm={2}>
            <TextField
              label="Volume %"
              type="number"
              size="small"
              fullWidth
              value={newSegment.volume}
              onChange={(e) => setNewSegment({...newSegment, volume: parseInt(e.target.value) || 100})}
            />
          </Grid>
          
          <Grid item xs={12} sm={2}>
            <Button
              variant="contained"
              onClick={createSegment}
              fullWidth
              startIcon={getSegmentIcon(newSegment.segment_type)}
            >
              Create
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Existing Segments */}
      <Typography variant="h6" gutterBottom>
        Segments ({segments.length})
      </Typography>

      {segments.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="body2" color="textSecondary">
            No segments created yet. Create your first segment above.
          </Typography>
        </Paper>
      ) : (
        <Grid container spacing={2}>
          {segments.map((segment) => (
            <Grid item xs={12} key={segment.id}>
              <Card>
                <CardContent>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                    <Chip
                      icon={getSegmentIcon(segment.segment_type)}
                      label={segment.segment_type.toUpperCase()}
                      color={getSegmentColor(segment.segment_type)}
                      size="small"
                      sx={{ mr: 2 }}
                    />
                    <Typography variant="body2" sx={{ mr: 2 }}>
                      Timeline: {formatTime(segment.timeline_start)} - {formatTime(segment.timeline_start + (segment.end_ms - segment.start_ms))}
                    </Typography>
                    {segment.is_looped && <LoopIcon sx={{ mr: 1, color: 'primary.main' }} />}
                    <Box sx={{ ml: 'auto' }}>
                      <IconButton 
                        size="small" 
                        color="error"
                        onClick={() => deleteSegment(segment.id)}
                      >
                        <DeleteIcon />
                      </IconButton>
                    </Box>
                  </Box>

                  {/* Audio Controls */}
                  {segment.file_path ? (
                    <Box sx={{ mb: 2 }}>
                      <Chip label="Audio Loaded" color="success" size="small" sx={{ mr: 1 }} />
                      <Button
                        size="small"
                        startIcon={playingSegment === segment.id ? <PauseIcon /> : <PlayIcon />}
                        onClick={() => handlePlayPause(segment)}
                      >
                        {playingSegment === segment.id ? 'Pause' : 'Play'}
                      </Button>
                    </Box>
                  ) : (
                    <Box sx={{ mb: 2, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      {/* Recording Option */}
                      <ReactMediaRecorder
                        audio
                        onStop={(blobUrl, blob) => handleRecordingComplete(segment.id, blob)}
                        render={({ status, startRecording, stopRecording }) => (
                          <Box sx={{ display: 'flex', gap: 1 }}>
                            {status === 'recording' ? (
                              <Button
                                variant="contained"
                                color="error"
                                size="small"
                                startIcon={<StopIcon />}
                                onClick={stopRecording}
                              >
                                Stop Recording
                              </Button>
                            ) : (
                              <Button
                                variant="outlined"
                                size="small"
                                startIcon={<MicIcon />}
                                onClick={startRecording}
                                disabled={uploadingSegment === segment.id}
                              >
                                Record
                              </Button>
                            )}
                            {status === 'recording' && (
                              <Chip label="Recording..." color="error" size="small" />
                            )}
                          </Box>
                        )}
                      />

                      {/* Upload Option */}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/*,video/webm"
                        style={{ display: 'none' }}
                        onChange={(e) => handleFileSelect(e, uploadTargetSegment)}
                      />
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<UploadIcon />}
                        onClick={() => {
                          setUploadTargetSegment(segment.id);
                          fileInputRef.current?.click();
                        }}
                        disabled={uploadingSegment === segment.id}
                      >
                        Upload Audio
                      </Button>

                      {uploadingSegment === segment.id && (
                        <Box sx={{ display: 'flex', alignItems: 'center', ml: 2 }}>
                          <LinearProgress sx={{ width: 100, mr: 1 }} />
                          <Typography variant="caption">Uploading...</Typography>
                        </Box>
                      )}
                    </Box>
                  )}

                  {/* Segment Controls */}
                  <Grid container spacing={2} alignItems="center">
                    {/* Volume Control */}
                    <Grid item xs={12} sm={4}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <VolumeIcon fontSize="small" />
                        <Slider
                          value={segment.volume}
                          onChange={(e, newValue) => updateSegment(segment.id, { volume: newValue })}
                          min={0}
                          max={200}
                          step={5}
                          sx={{ flexGrow: 1 }}
                          valueLabelDisplay="auto"
                          valueLabelFormat={value => `${value}%`}
                          size="small"
                        />
                        <Typography variant="caption" sx={{ minWidth: 40 }}>
                          {segment.volume}%
                        </Typography>
                      </Box>
                    </Grid>

                    {/* Timeline Position */}
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Timeline Position (ms)"
                        type="number"
                        size="small"
                        fullWidth
                        value={segment.timeline_start}
                        onChange={(e) => updateSegment(segment.id, { timeline_start: parseInt(e.target.value) || 0 })}
                      />
                    </Grid>

                    {/* Loop Control (for background music) */}
                    {segment.segment_type === 'background' && (
                      <Grid item xs={12} sm={4}>
                        <Button
                          variant={segment.is_looped ? "contained" : "outlined"}
                          size="small"
                          startIcon={<LoopIcon />}
                          onClick={() => updateSegment(segment.id, { is_looped: segment.is_looped ? 0 : 1 })}
                          fullWidth
                        >
                          {segment.is_looped ? 'Looping' : 'No Loop'}
                        </Button>
                      </Grid>
                    )}
                  </Grid>

                  {/* Fade Controls */}
                  <Box sx={{ mt: 2 }}>
                    <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                      <FadeIcon sx={{ mr: 1, fontSize: 16 }} />
                      Fade Effects
                    </Typography>
                    <Grid container spacing={2}>
                      <Grid item xs={6}>
                        <TextField
                          label="Fade In (ms)"
                          type="number"
                          size="small"
                          fullWidth
                          value={segment.fade_in_ms}
                          onChange={(e) => updateSegment(segment.id, { fade_in_ms: parseInt(e.target.value) || 0 })}
                        />
                      </Grid>
                      <Grid item xs={6}>
                        <TextField
                          label="Fade Out (ms)"
                          type="number"
                          size="small"
                          fullWidth
                          value={segment.fade_out_ms}
                          onChange={(e) => updateSegment(segment.id, { fade_out_ms: parseInt(e.target.value) || 0 })}
                        />
                      </Grid>
                    </Grid>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Upload Dialog */}
      <Dialog 
        open={uploadDialog} 
        onClose={() => setUploadDialog(false)}
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Upload Audio File</DialogTitle>
        <DialogContent>
          <Typography variant="body2" gutterBottom>
            Selected file: {selectedFile?.name}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Supported formats: MP3, WAV, OGG, M4A, WebM
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUploadDialog(false)}>Cancel</Button>
          <Button 
            onClick={() => uploadAudioFile(uploadTargetSegment)} 
            variant="contained"
            disabled={!selectedFile}
          >
            Upload
          </Button>
        </DialogActions>
      </Dialog>

      {/* Close Button */}
      <Box sx={{ mt: 3, textAlign: 'center' }}>
        <Button onClick={onClose} variant="outlined">
          Close Segment Editor
        </Button>
      </Box>
    </Box>
  );
};

export default SegmentEditor;