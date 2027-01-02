import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0000;

export default class EntryAbility extends UIAbility {
  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(DOMAIN, 'XiaojiaApp', '%{public}s', 'EntryAbility onCreate');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err: BusinessError) => {
      if (err.code) {
        hilog.error(DOMAIN, 'XiaojiaApp', 'Failed to load Index: %{public}s', JSON.stringify(err));
        return;
      }

      // 将顶部状态栏和底部导航栏统一设为与「小家时光」融为一体的暖纸色
      try {
        const mainWindow: window.Window = windowStage.getMainWindowSync();
        const sysBarProps: window.SystemBarProperties = {
          statusBarColor: '#FAF8F5',
          statusBarContentColor: '#2C2623',
          navigationBarColor: '#FFFFFF',
          navigationBarContentColor: '#2C2623',
        };
        mainWindow.setWindowSystemBarProperties(sysBarProps).catch((barErr: BusinessError) => {
          hilog.warn(DOMAIN, 'XiaojiaApp', 'Set system bar warning: %{public}s', barErr.message);
        });
      } catch (e) {
        const ex = e as BusinessError;
        hilog.warn(DOMAIN, 'XiaojiaApp', 'Window setup warning: %{public}s', ex.message);
      }
    });
  }
}
