import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {initAutoUpdateCheck} from './utils/autoUpdate.ts';
import './index.css';

initAutoUpdateCheck();
createRoot(document.getElementById('root')!).render(<App />);
