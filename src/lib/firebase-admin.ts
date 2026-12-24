import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const serviceAccountJson = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
const credential = serviceAccountJson
  ? cert(JSON.parse(serviceAccountJson))
  : undefined;

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
      ...(credential ? { credential } : {}),
    });

export const adminAuth = getAuth(adminApp);
