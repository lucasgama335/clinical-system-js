import { uploadsService } from '@/common/composition-root';
import { UploadsController } from './uploads.controller';

export const uploadsController = new UploadsController(uploadsService);
