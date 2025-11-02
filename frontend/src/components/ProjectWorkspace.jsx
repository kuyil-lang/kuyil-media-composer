import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Button,
  Paper,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Chip,
  Grid,
  IconButton,
  Divider,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  AppBar,
  Toolbar,
  Container,
  CircularProgress,
  Skeleton
} from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  Add as AddIcon,
  PlayArrow as PlayIcon,
  Stop as StopIcon,
  MusicNote as MusicNoteIcon,
  Delete as DeleteIcon,
  GetApp as DownloadIcon,
  ArrowUpward as ArrowUpIcon,
  ArrowDownward as ArrowDownIcon,
  Home as HomeIcon
} from '@mui/icons-material';
import axios from 'axios';
import TrackGroup from './TrackGroup';
import BackgroundMusicManager from './BackgroundMusicManager';
import CreateTrackGroupDialog from './CreateTrackGroupDialog';

function ProjectWorkspace() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  
  const API_BASE = '/api';
  
  const [project, setProject] = useState(null);
  const [trackGroups, setTrackGroups] = useState([]);
  const [openGroupDialog, setOpenGroupDialog] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const [error, setError] = useState(null);
  const [csvImportDialog, setCsvImportDialog] = useState(false);
  const [showBackgroundMusic, setShowBackgroundMusic] = useState(false);
  // Track group management state
  const [expandedPanel, setExpandedPanel] = useState(null);
  const [deleteConfirmDialog, setDeleteConfirmDialog] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState(null);
  const [zipFile, setZipFile] = useState(null);
  const [isImporting, setIsImporting] = useState(false);
  // Loading states
  const [isLoadingProject, setIsLoadingProject] = useState(true);
  const [isLoadingTrackGroups, setIsLoadingTrackGroups] = useState(true);

  // Memoized panel change handler to prevent re-creating functions
  const handlePanelChange = useCallback((panel) => (event, isExpanded) => {
    setExpandedPanel(isExpanded ? panel : null);
  }, []);

  // Memoized track group creation handler
  const handleCreateTrackGroup = useCallback(async (groupData) => {
    try {
      const payload = {
        name: groupData.name || 'New Track Group',
        position: groupData.insert_position === 'end' ? trackGroups.length : parseInt(groupData.insert_position) || 0
      };

      console.log('Creating track group with payload:', payload);
      console.log('URL:', `${API_BASE}/projects/${projectId}/track-groups`);
      
      const response = await axios.post(`${API_BASE}/projects/${projectId}/track-groups`, payload, {
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      console.log('Track group created successfully:', response.data);
      
      // Reload all track groups to get correct ordering
      console.log('Reloading track groups...');
      const updatedGroups = await axios.get(`${API_BASE}/projects/${projectId}/track-groups`);
      console.log('Updated groups:', updatedGroups.data);
      setTrackGroups(updatedGroups.data);
      
      setOpenGroupDialog(false);
    } catch (error) {
      console.error('Failed to create track group:', error);
      console.error('Error details:', error.response?.data);
      console.error('Status:', error.response?.status);
      alert(`Failed to create track group: ${error.response?.data?.error || error.message}`);
    }
  }, [API_BASE, projectId, trackGroups]);

  useEffect(() => {
    loadProject();
    loadTrackGroups();
  }, [projectId]);

  const loadProject = async () => {
    try {
      setIsLoadingProject(true);
      const response = await axios.get(`${API_BASE}/projects/${projectId}`);
      setProject(response.data);
      setError(null);
    } catch (error) {
      console.error('Failed to load project:', error);
      setError('Failed to load project. Please try refreshing the page.');
    } finally {
      setIsLoadingProject(false);
    }
  };

  const loadTrackGroups = async () => {
    try {
      setIsLoadingTrackGroups(true);
      const response = await axios.get(`${API_BASE}/projects/${projectId}/track-groups`);
      setTrackGroups(response.data);
      // Don't auto-expand first group to avoid unnecessary API calls on page load
      // Users can manually expand the groups they want to see
    } catch (error) {
      console.error('Failed to load track groups:', error);
    } finally {
      setIsLoadingTrackGroups(false);
    }
  };

  const openDeleteConfirm = (group) => {
    setGroupToDelete(group);
    setDeleteConfirmDialog(true);
  };

  const deleteTrackGroup = async () => {
    if (!groupToDelete) return;
    
    try {
      await axios.delete(`${API_BASE}/track-groups/${groupToDelete.id}`);
      setTrackGroups(trackGroups.filter(g => g.id !== groupToDelete.id));
      
      // Close the panel if it was the expanded one
      if (expandedPanel === groupToDelete.id) {
        const remainingGroups = trackGroups.filter(g => g.id !== groupToDelete.id);
        setExpandedPanel(remainingGroups.length > 0 ? remainingGroups[0].id : null);
      }
    } catch (error) {
      console.error('Failed to delete track group:', error);
      alert('Failed to delete track group');
    } finally {
      setDeleteConfirmDialog(false);
      setGroupToDelete(null);
    }
  };

  const moveTrackGroup = async (groupId, direction) => {
    const currentIndex = trackGroups.findIndex(g => g.id === groupId);
    if (currentIndex === -1) return;
    
    const newIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= trackGroups.length) return;
    
    try {
      // Create new order using the reorder API
      const newTrackGroups = [...trackGroups];
      [newTrackGroups[currentIndex], newTrackGroups[newIndex]] = [newTrackGroups[newIndex], newTrackGroups[currentIndex]];
      const newGroupIds = newTrackGroups.map(group => group.id);
      
      // Use the new reorder API endpoint
      await axios.post(`${API_BASE}/projects/${projectId}/track-groups/reorder`, {
        group_ids: newGroupIds
      });
      
      // Update local state
      setTrackGroups(newTrackGroups);
    } catch (error) {
      console.error('Failed to reorder track groups:', error);
      // Reload to get correct order
      loadTrackGroups();
    }
  };

  const handleZipImport = async () => {
    if (!zipFile) {
      alert('Please select a ZIP file.');
      return;
    }

    setIsImporting(true);
    try {
      // Create a FormData object to send the ZIP file
      const formData = new FormData();
      formData.append('zip_file', zipFile);

      const response = await axios.post(`${API_BASE}/projects/${projectId}/import-csv`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      // Import successful - data will be refreshed automatically
      
      // Refresh the project data
      loadProject();
      loadTrackGroups();
      
      // Close dialog and reset state
      setCsvImportDialog(false);
      setZipFile(null);
      
    } catch (error) {
      console.error('ZIP import failed:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Import failed';
      alert(`Import failed: ${errorMsg}`);
    } finally {
      setIsImporting(false);
    }
  };

  const composeProject = async () => {
    setIsComposing(true);
    try {
      const response = await axios.post(`${API_BASE}/projects/${projectId}/compose`);
      // Use returned path and open via static files mount
      const outPath = response.data?.output || response.data?.file_path;
      if (outPath) {
        const a = document.createElement('a');
        a.href = `${API_BASE}/files/${outPath}?v=${Date.now()}`;
        const ext = (outPath.split('.').pop() || 'mp3');
        a.download = `${project?.title || 'composition'}.${ext}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      // Composition completed
    } catch (error) {
      console.error('Failed to compose project:', error);
      alert('Composition failed. Please try again.');
    } finally {
      setIsComposing(false);
    }
  };

  const applyBackgroundMusic = async () => {
    try {
      const response = await axios.post(`${API_BASE}/projects/${projectId}/apply-background-music`);
      
      // Show success message with details
      const { applied_count, results } = response.data;
      if (applied_count > 0) {
        const details = results.map(r => `${r.track_group}: ${r.background_music}`).join('\n');
        alert(`Applied background music to ${applied_count} track groups:\n${details}`);
      } else {
        alert('No background music was applied. Make sure your track groups have emotions set and matching music exists in the library.');
      }
      
      // Refresh track groups to show updated segments
      loadTrackGroups();
    } catch (error) {
      console.error('Failed to apply background music:', error);
      alert('Failed to apply background music. Please try again.');
    }
  };

  if (error) {
    return (
      <Container maxWidth="lg" sx={{ mt: 3 }}>
        <Alert severity="error">
          {error}
        </Alert>
      </Container>
    );
  }

  const isLoading = isLoadingProject || !project;

  return (
    <Box sx={{ flexGrow: 1 }}>
      {/* Navigation Bar */}
      <AppBar position="static" sx={{ mb: 3 }}>
        <Toolbar>
          <IconButton
            edge="start"
            color="inherit"
            onClick={() => navigate('/')}
            sx={{ mr: 2 }}
          >
            <HomeIcon />
          </IconButton>
          <MusicNoteIcon sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            {isLoading ? 'Loading...' : project.title}
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.7 }}>
            Audio Composer
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg">
        <Paper sx={{ p: 3, mb: 3 }}>
          {isLoading ? (
            <>
              <Skeleton variant="text" width="60%" height={48} sx={{ mb: 1 }} />
              <Skeleton variant="text" width="80%" height={24} sx={{ mb: 2 }} />
              <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                <Skeleton variant="rectangular" width={180} height={42} />
                <Skeleton variant="rounded" width={80} height={32} />
              </Box>
            </>
          ) : (
            <>
              <Typography variant="h4" gutterBottom>
                {project.title}
              </Typography>
              <Typography variant="body1" color="textSecondary" paragraph>
                {project.description}
              </Typography>
              <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                <Button
                  variant="contained"
                  color="success"
                  size="large"
                  startIcon={isComposing ? <CircularProgress size={20} color="inherit" /> : <MusicNoteIcon />}
                  onClick={composeProject}
                  disabled={isComposing || trackGroups.length === 0}
                >
                  {isComposing ? 'Composing...' : 'Compose Audio'}
                </Button>
                <Chip label={`${trackGroups.length} Groups`} color="primary" />
              </Box>
            </>
          )}
        </Paper>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h5">Track Groups</Typography>
        {!isLoading && (
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              variant="outlined"
              startIcon={<MusicNoteIcon />}
              onClick={() => setShowBackgroundMusic(true)}
              size="small"
            >
              Background Music
            </Button>
            <Button
              variant="contained"
              color="secondary"
              startIcon={<MusicNoteIcon />}
              onClick={applyBackgroundMusic}
              size="small"
              disabled={trackGroups.length === 0}
            >
              Apply BG Music
            </Button>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={() => setCsvImportDialog(true)}
              size="small"
            >
              Import ZIP
            </Button>
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setOpenGroupDialog(true)}
            >
              Create Track Group
            </Button>
          </Box>
        )}
      </Box>

      {isLoadingTrackGroups ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[1, 2, 3].map((item) => (
            <Paper key={item} sx={{ p: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <Skeleton variant="text" width="30%" height={32} sx={{ mr: 2 }} />
                <Skeleton variant="rounded" width={60} height={24} />
              </Box>
              <Skeleton variant="text" width="70%" height={20} sx={{ mb: 1 }} />
              <Skeleton variant="rectangular" width="100%" height={120} />
            </Paper>
          ))}
        </Box>
      ) : trackGroups.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h6" color="textSecondary">
            No track groups yet
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
            Create your first track group to start recording dialogues
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setOpenGroupDialog(true)}
          >
            Create Track Group
          </Button>
        </Paper>
      ) : (
        trackGroups.map((group, index) => (
          <Box key={group.id} sx={{ position: 'relative' }}>
            {/* Track Group Controls - Outside Accordion */}
            <Box 
              sx={{ 
                position: 'absolute', 
                top: 8, 
                right: 8, 
                zIndex: 10,
                display: 'flex', 
                gap: 0.5,
                backgroundColor: 'background.paper',
                borderRadius: 1,
                padding: '2px'
              }}
            >
              <IconButton
                size="small"
                onClick={() => moveTrackGroup(group.id, 'up')}
                disabled={index === 0}
                title="Move Up"
              >
                <ArrowUpIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                onClick={() => moveTrackGroup(group.id, 'down')}
                disabled={index === trackGroups.length - 1}
                title="Move Down"
              >
                <ArrowDownIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                onClick={() => openDeleteConfirm(group)}
                color="error"
                title="Delete Track Group"
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Box>
            
            <Accordion 
              expanded={expandedPanel === group.id}
              onChange={handlePanelChange(group.id)}
              TransitionProps={{ timeout: 200 }} // Fast animation (200ms instead of default 300ms)
              sx={{ 
                pr: 12, // Add right padding to make room for controls
                '& .MuiCollapse-root': {
                  transition: 'height 0.2s cubic-bezier(0.4, 0, 0.2, 1)' // Smooth fast transition
                }
              }}
            >
              <AccordionSummary 
                expandIcon={<ExpandMoreIcon />}
                sx={{ 
                  '& .MuiAccordionSummary-content': { 
                    alignItems: 'center', 
                    gap: 2 
                  } 
                }}
              >
                <Typography variant="h6">{group.name}</Typography>
                {group.voice_actor && (
                  <Chip 
                    label={`🎭 ${group.voice_actor}`} 
                    size="small" 
                    color="primary" 
                    variant="outlined"
                  />
                )}
                {group.emotion && group.emotion !== 'none' && (
                  <Chip 
                    label={`😊 ${group.emotion}`} 
                    size="small" 
                    color="secondary" 
                    variant="outlined"
                  />
                )}
                <Chip label={`${(group.tracksCount ?? (group.tracks?.length || 0))} Tracks`} size="small" />
              </AccordionSummary>
            <AccordionDetails>
              <TrackGroup
                group={group}
                projectId={projectId}
                onUpdate={loadTrackGroups}
                isExpanded={expandedPanel === group.id}
              />
            </AccordionDetails>
            </Accordion>
          </Box>
        ))
      )}

      {/* Create Track Group Dialog */}
      <CreateTrackGroupDialog
        open={openGroupDialog}
        onClose={() => setOpenGroupDialog(false)}
        onCreateGroup={handleCreateTrackGroup}
        trackGroups={trackGroups}
      />

      {/* ZIP Import Dialog */}
      <Dialog 
        open={csvImportDialog} 
        onClose={() => setCsvImportDialog(false)} 
        maxWidth="md" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Import ZIP with CSV and Audio Files</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Upload a ZIP file containing a CSV file and all corresponding audio files. 
            CSV should have columns: "track_name", "dialogue_text", "audio_filename". 
            Optional columns: "voice_actor", "emotion" (will be assigned to the track group).
          </Typography>
          
          <Box sx={{ mb: 2 }}>
            <Typography variant="subtitle2" gutterBottom>
              Select ZIP File:
            </Typography>
            <input
              type="file"
              accept=".zip"
              onChange={(e) => setZipFile(e.target.files[0])}
              style={{ width: '100%' }}
            />
          </Box>

          {zipFile && (
            <Typography variant="body2" color="primary">
              ZIP File: {zipFile.name}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCsvImportDialog(false)}>Cancel</Button>
          <Button 
            onClick={handleZipImport} 
            variant="contained" 
            disabled={!zipFile || isImporting}
          >
            {isImporting ? 'Importing...' : 'Import ZIP'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog 
        open={deleteConfirmDialog} 
        onClose={() => setDeleteConfirmDialog(false)}
        maxWidth="sm" 
        fullWidth
        TransitionProps={{ timeout: 150 }} // Fast dialog animation
      >
        <DialogTitle>Delete Track Group</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete the track group <strong>"{groupToDelete?.name}"</strong>?
            This will permanently remove all tracks and segments in this group.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmDialog(false)}>Cancel</Button>
          <Button onClick={deleteTrackGroup} variant="contained" color="error">
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* Background Music Manager */}
      <BackgroundMusicManager
        open={showBackgroundMusic}
        onClose={() => setShowBackgroundMusic(false)}
      />
      </Container>
    </Box>
  );
}

export default React.memo(ProjectWorkspace);