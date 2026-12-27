import * as cornerstone from '@cornerstonejs/core';
import dicomImageLoader from '@cornerstonejs/dicom-image-loader';
import * as cornerstoneTools from '@cornerstonejs/tools';

let initializationPromise: Promise<void> | null = null;

export function ensureCornerstoneReady(): Promise<void> {
    if (!initializationPromise) {
        initializationPromise = Promise.resolve().then(() => {
            if (!cornerstone.isCornerstoneInitialized()) {
                cornerstone.init();
            }
            cornerstoneTools.init();
            const maxWorkers =
                typeof navigator !== 'undefined' && navigator.hardwareConcurrency
                    ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2)))
                    : 2;
            dicomImageLoader.init({ maxWebWorkers: maxWorkers });

            const toolsToRegister = [
                cornerstoneTools.WindowLevelTool,
                cornerstoneTools.ZoomTool,
                cornerstoneTools.PanTool,
                cornerstoneTools.StackScrollTool,
                cornerstoneTools.LengthTool,
                cornerstoneTools.AngleTool,
                cornerstoneTools.CrosshairsTool,
                cornerstoneTools.TrackballRotateTool,
            ];
            for (const tool of toolsToRegister) {
                cornerstoneTools.addTool(tool);
            }
        });
    }
    return initializationPromise;
}
