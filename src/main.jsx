import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import SecureAccessPreview from './components/SecureAccessPreview';
const securePreview = import.meta.env.VITE_SECURE_PREVIEW === 'true';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {securePreview ? <SecureAccessPreview /> : <App />}
  </React.StrictMode>
);
