import { loadAllData } from './services/storage.js';
import { GlobeController } from './globe/GlobeController.js';
import { AppUI } from './ui/AppUI.js';

async function bootstrap() {
  const container = document.getElementById('globe-canvas-container');
  const initialData = await loadAllData();

  let ui = null;

  const globe = new GlobeController(container, {
    onMarkerClick: (fpId) => {
      if (ui) ui.focusAndOpenFootprint(fpId, true);
    },
    onBackgroundClick: () => {
      if (ui) ui.handleGlobeBackgroundClick();
    },
    onSurfacePick: (pickInfo) => {
      if (ui) ui.handleSurfacePick(pickInfo);
    },
    onTelemetry: (info) => {
      if (ui) ui.handleTelemetryUpdate(info);
    },
    onFrameOverlay: (frameData) => {
      if (ui) ui.handleFrameUpdate(frameData);
    },
    onUserCameraInterrupt: () => {
      if (ui) ui.handleUserCameraInterrupt();
    },
  });

  ui = new AppUI(globe, initialData);

  // 异步加载全球 177 国与中国 35 省级多边形边界并点亮已造访版图
  await globe.initGeoData(initialData.footprints);
}

bootstrap().catch((err) => {
  console.error('[TerraTrace 启动异常]', err);
});
