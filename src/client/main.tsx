import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadWorkingState } from './workingState';

const root = createRoot(document.getElementById('root')!);
void loadWorkingState().then((initialState) => root.render(<App initialState={initialState} />));
