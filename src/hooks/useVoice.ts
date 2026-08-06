import { useContext } from 'preact/hooks';
import { TwilioVoiceContext } from '../context/TwilioVoiceContext';

export function useVoice() {
  const context = useContext(TwilioVoiceContext);
  if (!context) {
    throw new Error('useVoice must be used within a TwilioVoiceProvider');
  }
  return context;
}