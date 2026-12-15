import { Router } from 'express';
import { CATEGORIES, LOCATION_SUGGESTIONS } from '../config/referenceData.js';

const router = Router();

// Public and read-only: contains no user data.
router.get('/', (req, res) => {
  res.json({ data: { categories: CATEGORIES, locationSuggestions: LOCATION_SUGGESTIONS } });
});

export default router;
