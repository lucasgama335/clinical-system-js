import { Router } from 'express';
import { dashboardController } from './dashboard.composition';

export const dashboardRoutes = Router();

dashboardRoutes.get('/birthdays', dashboardController.getBirthdays);
