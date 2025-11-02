import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  Grid,
  Card,
  CardContent,
  CardActions,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Chip,
  LinearProgress,
  Slider,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Tabs,
  Tab,
  Skeleton
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  ViewTimeline as TimelineIcon
} from '@mui/icons-material';
import TimelineEditor from './TimelineEditor';
import SegmentEditor from './SegmentEditor';
import axios from 'axios';

function TrackGroup({ group, onUpdate, onDelete, isExpanded }) {
  const API_BASE = '/api';
  const [tracks, setTracks] = useState([]);
  const [openTrackDialog, setOpenTrackDialog] = useState(false);
  const [trackName, setTrackName] = useState('');
  const [voiceActor, setVoiceActor] = useState('');
  
  const [currentTab, setCurrentTab] = useState(0);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);
  const [tracksLoaded, setTracksLoaded] = useState(false); // Track if we've loaded tracks yet
  const [segmentEditorTrackId, setSegmentEditorTrackId] = useState(null);

  // Only load tracks when expanded and not already loaded
  useEffect(() => {
    if (isExpanded && !tracksLoaded) {
      loadTracks();
    }
  }, [isExpanded, tracksLoaded]);

  // Ensure tracks are loaded when user switches to the Timeline tab
  useEffect(() => {
    if (currentTab === 0 && !tracksLoaded) {
      loadTracks();
    }
  }, [currentTab, tracksLoaded]);

  // Reset tracks when group changes
  useEffect(() => {
    setTracks([]);
    setTracksLoaded(false);
    setIsLoadingTracks(false);
  }, [group.id]);

  const loadTracks = async () => {
    try {
      setIsLoadingTracks(true);
      const response = await axios.get(`${API_BASE}/track-groups/${group.id}/tracks`);
      setTracks(response.data);
      setTracksLoaded(true); // Mark tracks as loaded
    } catch (error) {
      console.error('Failed to load tracks:', error);
    } finally {
      setIsLoadingTracks(false);
    }
  };

  const createTrack = async () => {
    try {
      const response = await axios.post(`${API_BASE}/track-groups/${group.id}/tracks`, {
        name: trackName,
        voice_actor: voiceActor
      });
      
      setTracks([...tracks, response.data]);
      setOpenTrackDialog(false);
      setTrackName('');
      setVoiceActor('');
      onUpdate();
    } catch (error) {
      console.error('Failed to create track:', error);
    }
  };

  const deleteTrack = async (trackId) => {
    try {
      await axios.delete(`${API_BASE}/tracks/${trackId}`);
      setTracks(tracks.filter(t => t.id !== trackId));
      onUpdate();
    } catch (error) {
      console.error('Failed to delete track:', error);
    }
  };

  const uploadAudio = async (trackId, audioBlob) => {
    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, 'recording.wav');
      
      await axios.post(`${API_BASE}/tracks/${trackId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      loadTracks();
    } catch (error) {
      console.error('Failed to upload audio:', error);
    }
  };

  // Simplified UI: Only expose segment management from the track card

  return (
    <Box>
      <Typography variant="body2" color="textSecondary" paragraph>
        {group.description}
      </Typography>

      {/* Tab Navigation */}
      <Tabs value={currentTab} onChange={(e, newValue) => setCurrentTab(newValue)} sx={{ mb: 2 }}>
        <Tab label="Timeline Editor" />
        <Tab label="Track Management" />
      </Tabs>

      {currentTab === 0 ? (
        /* Timeline Editor Tab */
        <TimelineEditor 
          trackGroup={{ ...group, tracks }} 
          onUpdate={onUpdate}
        />
      ) : (
        /* Track Management Tab */
        <Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="h6">Tracks</Typography>
            <Button
              variant="outlined"
              size="small"
              startIcon={<AddIcon />}
              onClick={() => setOpenTrackDialog(true)}
            >
              Add Track
            </Button>
          </Box>

      {isLoadingTracks ? (
        <Grid container spacing={2}>
          {[1, 2].map((item) => (
            <Grid item xs={12} md={6} key={item}>
              <Card>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                    <Skeleton variant="text" width="60%" height={28} />
                    <Skeleton variant="circular" width={32} height={32} />
                  </Box>
                  <Skeleton variant="rounded" width={60} height={24} sx={{ mb: 2 }} />
                  <Skeleton variant="rectangular" width="100%" height={60} sx={{ mb: 1 }} />
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <Skeleton variant="rectangular" width={80} height={32} />
                    <Skeleton variant="rectangular" width={80} height={32} />
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      ) : tracks.length === 0 ? (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          <Typography variant="body2" color="textSecondary">
            No tracks in this group
          </Typography>
        </Paper>
      ) : (
        <Grid container spacing={2}>
          {tracks.map((track) => (
            <Grid item xs={12} md={6} key={track.id}>
              <Card>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                    <Typography variant="subtitle1">{track.name}</Typography>
                    <IconButton
                      onClick={() => deleteTrack(track.id)}
                      color="error"
                      size="small"
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Box>
                  
                  {track.voice_actor && String(track.voice_actor).trim().length > 0 && (
                    <Chip label={track.voice_actor} size="small" sx={{ mb: 2 }} />
                  )}
                  
                  <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
                    <Button
                      size="small"
                      startIcon={<TimelineIcon />}
                      onClick={() => setSegmentEditorTrackId(track.id)}
                      variant="outlined"
                    >
                      Manage Segments
                    </Button>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
        </Box>
      )}

      <Dialog 
        open={openTrackDialog} 
        onClose={() => setOpenTrackDialog(false)} 
        maxWidth="sm" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Add New Track</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Track Name"
            fullWidth
            variant="outlined"
            value={trackName}
            onChange={(e) => setTrackName(e.target.value)}
            sx={{ mb: 2 }}
            placeholder="e.g., Character A - Opening Line"
          />
          <TextField
            margin="dense"
            label="Voice Actor"
            fullWidth
            variant="outlined"
            value={voiceActor}
            onChange={(e) => setVoiceActor(e.target.value)}
            placeholder="Voice actor name"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenTrackDialog(false)}>Cancel</Button>
          <Button onClick={createTrack} variant="contained">Add Track</Button>
        </DialogActions>
      </Dialog>

        {/* Segment Editor Dialog */}
        {segmentEditorTrackId && (
          <Dialog 
            open={true} 
            onClose={() => setSegmentEditorTrackId(null)}
            maxWidth="lg"
            fullWidth
          >
            <DialogTitle>
              Manage Segments - {tracks.find(t => t.id === segmentEditorTrackId)?.name}
            </DialogTitle>
            <DialogContent>
              <SegmentEditor 
                trackId={segmentEditorTrackId}
                onUpdate={loadTracks}
                onClose={() => setSegmentEditorTrackId(null)}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setSegmentEditorTrackId(null)}>Close</Button>
            </DialogActions>
          </Dialog>
        )}
    </Box>
  );
}

export default React.memo(TrackGroup);