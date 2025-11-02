import React, { useState, useEffect } from 'react';
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Box,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  Container
} from '@mui/material';
import { 
  Add as AddIcon, 
  PlayArrow as PlayIcon, 
  Delete as DeleteIcon,
  MusicNote as MusicNoteIcon,
  Download as DownloadIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const API_BASE = '/api';

function ProjectList() {
  const [projects, setProjects] = useState([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [composedAudioStatus, setComposedAudioStatus] = useState({});
  const navigate = useNavigate();

  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      const response = await axios.get(`${API_BASE}/projects`);
      const projectsData = response.data;
      setProjects(projectsData);
      
      // Check for composed audio for each project
      const audioStatus = {};
      await Promise.all(
        projectsData.map(async (project) => {
          try {
            const audioResponse = await axios.get(`${API_BASE}/projects/${project.id}/composed-audio`);
            audioStatus[project.id] = audioResponse.data;
            console.log(`Project ${project.id} composed audio status:`, audioResponse.data);
          } catch (error) {
            console.error(`Failed to check composed audio for project ${project.id}:`, error);
            audioStatus[project.id] = { has_composed_audio: false };
          }
        })
      );
      console.log('Final audioStatus:', audioStatus);
      setComposedAudioStatus(audioStatus);
      
    } catch (error) {
      console.error('Failed to load projects:', error);
    }
  };

  const createProject = async () => {
    try {
      const response = await axios.post(`${API_BASE}/projects`, {
        title: projectTitle,
        description: projectDescription
      });
      
      console.log('Created project response:', response.data);
      
      // Reload projects list to ensure fresh data
      await loadProjects();
      
      setOpenDialog(false);
      setProjectTitle('');
      setProjectDescription('');
    } catch (error) {
      console.error('Failed to create project:', error);
      alert('Failed to create project. Check console for details.');
    }
  };

  const deleteProject = async (projectId) => {
    try {
      await axios.delete(`${API_BASE}/projects/${projectId}`);
      setProjects(projects.filter(p => p.id !== projectId));
    } catch (error) {
      console.error('Failed to delete project:', error);
    }
  };

  const openProject = (projectId) => {
    navigate(`/project/${projectId}`);
  };

  const downloadComposedAudio = async (projectId, projectTitle) => {
    try {
      const response = await axios.get(`${API_BASE}/projects/${projectId}/download-composed`, {
        responseType: 'blob'
      });
      
      // Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${projectTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_composed_audio.mp3`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
    } catch (error) {
      console.error('Failed to download composed audio:', error);
      alert('Failed to download composed audio. Please try again.');
    }
  };

  return (
    <Box sx={{ flexGrow: 1 }}>
      {/* Navigation Bar */}
      <AppBar position="static" sx={{ mb: 3 }}>
        <Toolbar>
          <MusicNoteIcon sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            Audio Composer
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg">
        {/* Header with Add Button */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1">
            Audio Projects
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setOpenDialog(true)}
            size="large"
          >
            New Project
          </Button>
        </Box>

        {/* Projects Table */}
        <TableContainer component={Paper}>
          <Table sx={{ minWidth: 650 }} aria-label="projects table">
            <TableHead>
              <TableRow>
                <TableCell>
                  <Typography variant="subtitle1" fontWeight="bold">
                    Project Title
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle1" fontWeight="bold">
                    Description
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  <Typography variant="subtitle1" fontWeight="bold">
                    Groups
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  <Typography variant="subtitle1" fontWeight="bold">
                    Created
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  <Typography variant="subtitle1" fontWeight="bold">
                    Actions
                  </Typography>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {projects.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <Typography variant="body1" color="textSecondary">
                      No projects found. Create your first project to get started!
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                projects.map((project) => (
                  <TableRow
                    key={project.id}
                    sx={{ '&:last-child td, &:last-child th': { border: 0 } }}
                    hover
                  >
                    <TableCell component="th" scope="row">
                      <Typography variant="body1" fontWeight="medium">
                        {project.title}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" color="textSecondary">
                        {project.description || 'No description'}
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Chip 
                        label={project.track_groups?.length || 0}
                        size="small"
                        color="primary"
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="body2" color="textSecondary">
                        {(() => {
                          // Be resilient to backend field name and format differences
                          const raw = project.created_at ?? project.createdAt;

                          const parseDate = (val) => {
                            if (val == null) return null;
                            // Numeric epoch seconds/ms
                            if (typeof val === 'number') {
                              const ms = val > 1e12 ? val : val * 1000;
                              const d = new Date(ms);
                              return isNaN(d.getTime()) ? null : d;
                            }
                            if (typeof val === 'string') {
                              const trimmed = val.trim();
                              // String numeric
                              if (/^\d+$/.test(trimmed)) {
                                const num = parseInt(trimmed, 10);
                                const ms = num > 1e12 ? num : num * 1000;
                                const d = new Date(ms);
                                return isNaN(d.getTime()) ? null : d;
                              }
                              // Common SQLite timestamp "YYYY-MM-DD HH:MM:SS" -> make ISO
                              let iso = trimmed;
                              if (trimmed.includes(' ') && !trimmed.includes('T')) {
                                iso = trimmed.replace(' ', 'T');
                              }
                              // If no timezone info, assume UTC to avoid local parsing quirks
                              if (/T\d{2}:\d{2}:\d{2}$/.test(iso)) {
                                iso = iso + 'Z';
                              }
                              const d = new Date(iso);
                              if (!isNaN(d.getTime())) return d;
                            }
                            return null;
                          };

                          const d = parseDate(raw);
                          return d ? d.toLocaleDateString() : '—';
                        })()}
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                        <Button
                          variant="contained"
                          startIcon={<PlayIcon />}
                          onClick={() => openProject(project.id)}
                          size="small"
                        >
                          Open
                        </Button>
                        {(() => {
                          const hasAudio = composedAudioStatus[project.id]?.has_composed_audio;
                          console.log(`Render check - Project ${project.id}:`, {
                            status: composedAudioStatus[project.id],
                            hasAudio,
                            shouldShowButton: !!hasAudio
                          });
                          return hasAudio;
                        })() && (
                          <IconButton
                            onClick={() => downloadComposedAudio(project.id, project.title)}
                            color="success"
                            size="small"
                            title="Download composed audio"
                          >
                            <DownloadIcon />
                          </IconButton>
                        )}
                        <IconButton
                          onClick={() => deleteProject(project.id)}
                          color="error"
                          size="small"
                        >
                          <DeleteIcon />
                        </IconButton>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Container>

      {/* Create Project Dialog */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create New Project</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Project Title"
            fullWidth
            variant="outlined"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            sx={{ mb: 2 }}
            placeholder="e.g., Podcast Episode 1, Audio Drama Scene 3"
          />
          <TextField
            margin="dense"
            label="Description"
            fullWidth
            multiline
            rows={3}
            variant="outlined"
            value={projectDescription}
            onChange={(e) => setProjectDescription(e.target.value)}
            placeholder="Describe your audio project..."
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)}>Cancel</Button>
          <Button onClick={createProject} variant="contained">Create Project</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default ProjectList;