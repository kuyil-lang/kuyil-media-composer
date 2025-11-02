import React, { useState, useCallback } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Button
} from '@mui/material';

// Available emotions for dialogue expression
const EMOTION_OPTIONS = [
  'none', 'Joy', 'Surprise', 'Sadness', 'Anger', 'Fear', 
  'Disgust', 'Guilt', 'Anxiety', 'Excitement', 'Confusion', 'Embarrassment'
];

function CreateTrackGroupDialog({ open, onClose, onCreateGroup, trackGroups }) {
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupVoiceActor, setGroupVoiceActor] = useState('');
  const [groupEmotion, setGroupEmotion] = useState('none');
  const [groupInsertPosition, setGroupInsertPosition] = useState('end');

  // Memoized form handlers to prevent unnecessary re-renders
  const handleGroupNameChange = useCallback((e) => setGroupName(e.target.value), []);
  const handleGroupDescriptionChange = useCallback((e) => setGroupDescription(e.target.value), []);
  const handleGroupVoiceActorChange = useCallback((e) => setGroupVoiceActor(e.target.value), []);
  const handleGroupEmotionChange = useCallback((e) => setGroupEmotion(e.target.value), []);
  const handleGroupInsertPositionChange = useCallback((e) => setGroupInsertPosition(e.target.value), []);

  const handleCreate = useCallback(() => {
    const groupData = {
      name: groupName,
      description: groupDescription,
      voice_actor: groupVoiceActor,
      emotion: groupEmotion,
      insert_position: groupInsertPosition
    };
    
    onCreateGroup(groupData);
    
    // Reset form
    setGroupName('');
    setGroupDescription('');
    setGroupVoiceActor('');
    setGroupEmotion('none');
    setGroupInsertPosition('end');
  }, [groupName, groupDescription, groupVoiceActor, groupEmotion, groupInsertPosition, onCreateGroup]);

  const handleClose = useCallback(() => {
    // Reset form when closing
    setGroupName('');
    setGroupDescription('');
    setGroupVoiceActor('');
    setGroupEmotion('none');
    setGroupInsertPosition('end');
    onClose();
  }, [onClose]);

  return (
    <Dialog 
      open={open} 
      onClose={handleClose} 
      maxWidth="sm" 
      fullWidth
      TransitionProps={{ timeout: 150 }}
    >
      <DialogTitle>Create Track Group</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          margin="dense"
          label="Group Name"
          fullWidth
          variant="outlined"
          value={groupName}
          onChange={handleGroupNameChange}
          sx={{ mb: 2 }}
          placeholder="e.g., Scene 1 - Introduction"
        />
        <TextField
          margin="dense"
          label="Description"
          fullWidth
          multiline
          rows={2}
          variant="outlined"
          value={groupDescription}
          onChange={handleGroupDescriptionChange}
          placeholder="Describe the dialogue or scene"
          sx={{ mb: 2 }}
        />
        <TextField
          margin="dense"
          label="Voice Actor"
          fullWidth
          variant="outlined"
          value={groupVoiceActor}
          onChange={handleGroupVoiceActorChange}
          placeholder="Voice actor name (optional)"
          sx={{ mb: 2 }}
        />
        <FormControl fullWidth margin="dense">
          <InputLabel>Emotion/Expression</InputLabel>
          <Select
            value={groupEmotion}
            onChange={handleGroupEmotionChange}
            label="Emotion/Expression"
          >
            {EMOTION_OPTIONS.map((emotion) => (
              <MenuItem key={emotion} value={emotion}>
                {emotion}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl fullWidth margin="dense" sx={{ mt: 2 }}>
          <InputLabel>Insert Position</InputLabel>
          <Select
            value={groupInsertPosition}
            onChange={handleGroupInsertPositionChange}
            label="Insert Position"
          >
            <MenuItem value="end">At End (Default)</MenuItem>
            <MenuItem value="0">At Beginning</MenuItem>
            {trackGroups.map((_, index) => (
              <MenuItem key={index + 1} value={index + 1}>
                After "{trackGroups[index]?.name || `Group ${index + 1}`}"
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose}>Cancel</Button>
        <Button onClick={handleCreate} variant="contained">Create</Button>
      </DialogActions>
    </Dialog>
  );
}

export default React.memo(CreateTrackGroupDialog);