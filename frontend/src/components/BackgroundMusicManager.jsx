import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  Card,
  CardContent,
  CardActions,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Grid,
  IconButton,
  Chip,
  LinearProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  FormControlLabel
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  MusicNote as MusicNoteIcon,
  PlayArrow as PlayIcon,
  Stop as StopIcon,
  SelectAll as SelectAllIcon,
  Edit as EditIcon
} from '@mui/icons-material';
import axios from 'axios';

const API_BASE = '/api';

// Predefined mood and genre options (matching backend classification)
const MOOD_OPTIONS = [
  'happy', 'sad', 'calm', 'angry', 'mysterious', 'romantic', 'tense', 'neutral'
];

const GENRE_OPTIONS = [
  'ambient', 'orchestral', 'electronic', 'acoustic', 'rock', 'jazz', 'world', 'cinematic', 'piano'
];

function BackgroundMusicManager({ open, onClose, onSelect }) {
  const [musicTracks, setMusicTracks] = useState([]);
  const [openUploadDialog, setOpenUploadDialog] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [playingTrack, setPlayingTrack] = useState(null);
  const [currentAudio, setCurrentAudio] = useState(null);
  
  // Batch operations state
  const [selectedTracks, setSelectedTracks] = useState(new Set());
  const [batchOperationDialog, setBatchOperationDialog] = useState(false);
  const [batchOperation, setBatchOperation] = useState('');
  const [batchData, setBatchData] = useState({ mood: '', genre: '' });
  const [processing, setProcessing] = useState(false);
  
  // Upload form state
  const [uploadData, setUploadData] = useState({
    name: '',
    description: '',
    genre: '',
    mood: '',
    file: null
  });

  useEffect(() => {
    if (open) {
      loadBackgroundMusic();
    } else {
      // Cleanup audio when dialog closes
      if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        setCurrentAudio(null);
        setPlayingTrack(null);
      }
    }
  }, [open, currentAudio]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (currentAudio) {
        currentAudio.pause();
        setCurrentAudio(null);
      }
    };
  }, [currentAudio]);

  const loadBackgroundMusic = async () => {
    try {
      const response = await axios.get(`${API_BASE}/background-music`);
      setMusicTracks(response.data);
    } catch (error) {
      console.error('Failed to load background music:', error);
    }
  };

  const uploadBackgroundMusic = async () => {
    if (!uploadData.name || !uploadData.file) {
      alert('Please provide a name and select an audio file');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('name', uploadData.name);
      formData.append('description', uploadData.description);
      formData.append('genre', uploadData.genre);
      formData.append('mood', uploadData.mood);
      formData.append('audio', uploadData.file);

      const response = await axios.post(`${API_BASE}/background-music`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setMusicTracks([...musicTracks, response.data]);
      setOpenUploadDialog(false);
      resetUploadForm();
      // Background music uploaded successfully
    } catch (error) {
      console.error('Failed to upload background music:', error);
      alert('Failed to upload background music. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const deleteBackgroundMusic = async (musicId) => {
    if (!confirm('Are you sure you want to delete this background music?')) {
      return;
    }

    try {
      await axios.delete(`${API_BASE}/background-music/${musicId}`);
      setMusicTracks(musicTracks.filter(track => track.id !== musicId));
    } catch (error) {
      console.error('Failed to delete background music:', error);
      alert('Failed to delete background music');
    }
  };

  const resetUploadForm = () => {
    setUploadData({
      name: '',
      description: '',
      genre: '',
      mood: '',
      file: null
    });
  };

  const handleFileChange = (event) => {
    const file = event.target.files[0];
    if (file) {
      setUploadData({ ...uploadData, file });
    }
  };

  const playTrack = async (trackId) => {
    try {
      // Stop current audio if playing
      if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        setCurrentAudio(null);
      }

      // If clicking on already playing track, just stop
      if (playingTrack === trackId) {
        setPlayingTrack(null);
        return;
      }

      // Find the track to get its file path
      const track = musicTracks.find(t => t.id === trackId);
      if (!track) {
        console.error('Track not found');
        return;
      }

      // Create audio URL for the background music file
      // file_path already contains the full path (e.g., "uploads/bgm/file.mp3")
      const audioUrl = `${API_BASE}/files/${track.file_path}`;
      console.log('Playing background music from:', audioUrl);

      // Create and configure audio element
      const audio = new Audio();
      audio.src = audioUrl;
      audio.preload = 'metadata';

      // Set up event listeners
      audio.onloadeddata = () => {
        console.log('Audio loaded, starting playback');
        audio.play();
        setPlayingTrack(trackId);
        setCurrentAudio(audio);
      };

      audio.onended = () => {
        console.log('Audio playback ended');
        setPlayingTrack(null);
        setCurrentAudio(null);
      };

      audio.onerror = (e) => {
        console.error('Audio playback error:', e);
        setPlayingTrack(null);
        setCurrentAudio(null);
        alert('Failed to play audio. Please check if the file exists.');
      };

      // Load the audio
      audio.load();

    } catch (error) {
      console.error('Error playing track:', error);
      setPlayingTrack(null);
    }
  };

  const formatDuration = (ms) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  // Batch operations
  const handleTrackSelect = (trackId) => {
    const newSelected = new Set(selectedTracks);
    if (newSelected.has(trackId)) {
      newSelected.delete(trackId);
    } else {
      newSelected.add(trackId);
    }
    setSelectedTracks(newSelected);
  };

  const selectAllTracks = () => {
    if (selectedTracks.size === musicTracks.length) {
      setSelectedTracks(new Set());
    } else {
      setSelectedTracks(new Set(musicTracks.map(t => t.id)));
    }
  };

  const executeBatchOperation = async () => {
    setProcessing(true);
    try {
      const selectedIds = Array.from(selectedTracks);
      
      if (batchOperation === 'delete') {
        // Batch delete
        for (const trackId of selectedIds) {
          await deleteBackgroundMusic(trackId);
        }
      } else if (batchOperation === 'update') {
        // Batch update mood/genre
        const updates = selectedIds.map(id => ({
          id,
          ...batchData
        }));
        
        for (const update of updates) {
          await axios.put(`${API_BASE}/background-music/${update.id}`, update);
        }
        await loadBackgroundMusic();
      }
      
      setSelectedTracks(new Set());
      setBatchOperationDialog(false);
    } catch (error) {
      console.error('Batch operation failed:', error);
      alert('Batch operation failed. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  const startBatchOperation = (operation) => {
    if (selectedTracks.size === 0) {
      alert('Please select tracks first');
      return;
    }
    setBatchOperation(operation);
    setBatchOperationDialog(true);
  };

  return (
    <>
      <Dialog 
        open={open} 
        onClose={onClose} 
        maxWidth="lg" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            Background Music Library
            <Button
              startIcon={<AddIcon />}
              onClick={() => setOpenUploadDialog(true)}
              variant="contained"
            >
              Upload Music
            </Button>
          </Box>
          
          {/* Batch Operations */}
          <Box sx={{ display: 'flex', gap: 1, mt: 2, alignItems: 'center' }}>
            <Button
              startIcon={<SelectAllIcon />}
              onClick={selectAllTracks}
              size="small"
              variant="outlined"
            >
              {selectedTracks.size === musicTracks.length ? 'Deselect All' : 'Select All'}
            </Button>
            
            {selectedTracks.size > 0 && (
              <>
                <Typography variant="body2" color="text.secondary">
                  {selectedTracks.size} selected
                </Typography>
                
                <Button
                  startIcon={<EditIcon />}
                  onClick={() => startBatchOperation('update')}
                  size="small"
                  variant="outlined"
                  color="primary"
                >
                  Batch Update
                </Button>
                
                <Button
                  startIcon={<DeleteIcon />}
                  onClick={() => startBatchOperation('delete')}
                  size="small"
                  variant="outlined"
                  color="error"
                >
                  Batch Delete
                </Button>
              </>
            )}
          </Box>
        </DialogTitle>
        <DialogContent>
          {musicTracks.length === 0 ? (
            <Paper sx={{ p: 3, textAlign: 'center' }}>
              <MusicNoteIcon sx={{ fontSize: 48, color: 'text.secondary', mb: 2 }} />
              <Typography variant="body1" color="textSecondary">
                No background music uploaded yet
              </Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
                Upload audio files to use as background music in your compositions
              </Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setOpenUploadDialog(true)}
              >
                Upload Your First Track
              </Button>
            </Paper>
          ) : (
            <Grid container spacing={2}>
              {musicTracks.map((track) => (
                <Grid item xs={12} sm={6} md={4} key={track.id}>
                  <Card>
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                        <Typography variant="h6" gutterBottom sx={{ flex: 1 }}>
                          {track.name}
                        </Typography>
                        <Checkbox
                          checked={selectedTracks.has(track.id)}
                          onChange={() => handleTrackSelect(track.id)}
                          size="small"
                        />
                      </Box>
                      
                      <Box sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
                        {track.genre && (
                          <Chip label={track.genre} size="small" color="primary" />
                        )}
                        {track.mood && (
                          <Chip label={track.mood} size="small" color="secondary" />
                        )}
                      </Box>
                      
                      {track.duration_ms > 0 && (
                        <Typography variant="body2" color="textSecondary" gutterBottom>
                          Duration: {formatDuration(track.duration_ms)}
                        </Typography>
                      )}
                      
                      {track.description && (
                        <Typography variant="body2" color="textSecondary">
                          {track.description}
                        </Typography>
                      )}
                    </CardContent>
                    <CardActions>
                      <Button
                        size="small"
                        startIcon={playingTrack === track.id ? <StopIcon /> : <PlayIcon />}
                        onClick={() => playTrack(track.id)}
                      >
                        {playingTrack === track.id ? 'Stop' : 'Preview'}
                      </Button>
                      {onSelect && (
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => onSelect(track)}
                        >
                          Select
                        </Button>
                      )}
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => deleteBackgroundMusic(track.id)}
                      >
                        <DeleteIcon />
                      </IconButton>
                    </CardActions>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Upload Dialog */}
      <Dialog 
        open={openUploadDialog} 
        onClose={() => setOpenUploadDialog(false)} 
        maxWidth="sm" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Upload Background Music</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Music Name"
            fullWidth
            variant="outlined"
            value={uploadData.name}
            onChange={(e) => setUploadData({ ...uploadData, name: e.target.value })}
            sx={{ mb: 2 }}
            placeholder="e.g., Peaceful Piano, Dramatic Orchestra"
          />
          
          <TextField
            margin="dense"
            label="Description"
            fullWidth
            multiline
            rows={2}
            variant="outlined"
            value={uploadData.description}
            onChange={(e) => setUploadData({ ...uploadData, description: e.target.value })}
            sx={{ mb: 2 }}
            placeholder="Describe the mood and style of this music"
          />
          
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={6}>
              <FormControl fullWidth>
                <InputLabel>Genre</InputLabel>
                <Select
                  value={uploadData.genre}
                  onChange={(e) => setUploadData({ ...uploadData, genre: e.target.value })}
                  label="Genre"
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {GENRE_OPTIONS.map((genre) => (
                    <MenuItem key={genre} value={genre}>
                      {genre}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={6}>
              <FormControl fullWidth>
                <InputLabel>Mood</InputLabel>
                <Select
                  value={uploadData.mood}
                  onChange={(e) => setUploadData({ ...uploadData, mood: e.target.value })}
                  label="Mood"
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {MOOD_OPTIONS.map((mood) => (
                    <MenuItem key={mood} value={mood}>
                      {mood}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
          
          <Box sx={{ mb: 2 }}>
            <Typography variant="subtitle2" gutterBottom>
              Audio File:
            </Typography>
            <input
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              style={{ width: '100%', padding: '8px' }}
            />
            {uploadData.file && (
              <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
                Selected: {uploadData.file.name}
              </Typography>
            )}
          </Box>
          
          {uploading && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="caption">Uploading...</Typography>
              <LinearProgress />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => {
            setOpenUploadDialog(false);
            resetUploadForm();
          }}>
            Cancel
          </Button>
          <Button 
            onClick={uploadBackgroundMusic} 
            variant="contained"
            disabled={uploading || !uploadData.name || !uploadData.file}
          >
            Upload
          </Button>
        </DialogActions>
      </Dialog>

      {/* Batch Operation Dialog */}
      <Dialog 
        open={batchOperationDialog} 
        onClose={() => setBatchOperationDialog(false)} 
        maxWidth="sm" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>
          {batchOperation === 'delete' ? 'Batch Delete' : 'Batch Update'} 
          ({selectedTracks.size} tracks)
        </DialogTitle>
        
        <DialogContent>
          {batchOperation === 'delete' ? (
            <Typography>
              Are you sure you want to delete {selectedTracks.size} selected track(s)? 
              This action cannot be undone.
            </Typography>
          ) : (
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={6}>
                <FormControl fullWidth>
                  <InputLabel>Mood</InputLabel>
                  <Select
                    value={batchData.mood}
                    onChange={(e) => setBatchData({ ...batchData, mood: e.target.value })}
                    label="Mood"
                  >
                    <MenuItem value="">
                      <em>Keep Current</em>
                    </MenuItem>
                    {MOOD_OPTIONS.map((mood) => (
                      <MenuItem key={mood} value={mood}>
                        {mood}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid item xs={6}>
                <FormControl fullWidth>
                  <InputLabel>Genre</InputLabel>
                  <Select
                    value={batchData.genre}
                    onChange={(e) => setBatchData({ ...batchData, genre: e.target.value })}
                    label="Genre"
                  >
                    <MenuItem value="">
                      <em>Keep Current</em>
                    </MenuItem>
                    {GENRE_OPTIONS.map((genre) => (
                      <MenuItem key={genre} value={genre}>
                        {genre}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          )}
          
          {processing && <LinearProgress sx={{ mt: 2 }} />}
        </DialogContent>
        
        <DialogActions>
          <Button 
            onClick={() => setBatchOperationDialog(false)}
            disabled={processing}
          >
            Cancel
          </Button>
          <Button 
            onClick={executeBatchOperation}
            variant="contained"
            color={batchOperation === 'delete' ? 'error' : 'primary'}
            disabled={processing || (batchOperation === 'update' && !batchData.mood && !batchData.genre)}
          >
            {processing ? 'Processing...' : (batchOperation === 'delete' ? 'Delete' : 'Update')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default BackgroundMusicManager;