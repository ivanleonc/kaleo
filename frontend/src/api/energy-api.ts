import axios from 'axios';
import { enrichAxiosError } from '@/api/axios';

export const ENERGY_API_URL = (
  import.meta.env.VITE_ENERGY_API_URL as string | undefined
)?.trim() ?? '';

export const ENERGY_UPLOAD_PATH =
  (import.meta.env.VITE_ENERGY_UPLOAD_PATH as string | undefined)?.trim() ||
  '/energy/upload/';

export const ENERGY_ASYNC_UPLOAD_PATH =
  (import.meta.env.VITE_ENERGY_ASYNC_UPLOAD_PATH as string | undefined)?.trim() ||
  '/energy/upload/async/';

export const ENERGY_JOBS_PATH =
  (import.meta.env.VITE_ENERGY_JOBS_PATH as string | undefined)?.trim() ||
  '/energy/jobs/';

// Archivos grandes se procesan en segundo plano con polling.
export const ENERGY_ASYNC_THRESHOLD = 50 * 1024 * 1024;

export const IS_ENERGY_MOCK = ENERGY_API_URL.length === 0;

export const energyClient = axios.create({
  baseURL: ENERGY_API_URL || 'http://localhost:8000/api',
  // El Excel completo puede tardar ~20 minutos en procesarse.
  timeout: 2_400_000,
  headers: {
    Accept: 'application/json',
    // Evita la pagina intersticial de ngrok en el plan gratuito.
    'ngrok-skip-browser-warning': 'true',
  },
});

energyClient.interceptors.response.use(
  (response) => response,
  (error) => {
    enrichAxiosError(error);
    return Promise.reject(error);
  },
);
