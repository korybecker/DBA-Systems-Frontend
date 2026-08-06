import { useVoice } from '../hooks/useVoice';

export function ActiveCallBar() {
  const { status, activeContact, callDuration, isMuted, toggleMute, hangup } = useVoice();

  // Only render if we are actively dialing, ringing, or connected
  if (!['dialing', 'ringing', 'connected'].includes(status)) {
    return null;
  }

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      backgroundColor: '#1f2937',
      color: '#fff',
      padding: '16px 24px',
      borderRadius: '8px',
      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)',
      display: 'flex',
      alignItems: 'center',
      gap: '16px',
      zIndex: 9999,
    }}>
      <div>
        <div style={{ fontWeight: 'bold' }}>
          {activeContact?.name || activeContact?.phone}
        </div>
        <div style={{ fontSize: '12px', color: '#9ca3af' }}>
          {status === 'dialing' && 'Dialing...'}
          {status === 'ringing' && 'Ringing...'}
          {status === 'connected' && `Connected (${formatTime(callDuration)})`}
        </div>
      </div>

      <button
        onClick={toggleMute}
        style={{
          padding: '8px 12px',
          backgroundColor: isMuted ? '#f59e0b' : '#374151',
          border: 'none',
          borderRadius: '4px',
          color: '#fff',
          cursor: 'pointer',
        }}
      >
        {isMuted ? 'Unmute' : 'Mute'}
      </button>

      <button
        onClick={hangup}
        style={{
          padding: '8px 16px',
          backgroundColor: '#ef4444',
          border: 'none',
          borderRadius: '4px',
          color: '#fff',
          fontWeight: 'bold',
          cursor: 'pointer',
        }}
      >
        End Call
      </button>
    </div>
  );
}