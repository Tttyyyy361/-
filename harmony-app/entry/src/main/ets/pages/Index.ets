import { webview } from '@kit.ArkWeb';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { camera, cameraPicker } from '@kit.CameraKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

// 如以后更换服务器 IP 或绑定域名，只需修改这一行
const SERVER_URL: string = 'https://47.112.215.217';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private lastBackTime: number = 0;
  @State private loadProgress: number = 0;
  @State private isLoading: boolean = true;
  @State private hasError: boolean = false;
  @State private errorMsg: string = '';

  // 鸿蒙左右边缘右滑返回：先在页面内逐层返回（大图 -> 合集 -> 首页），已在首页时 2 秒内再滑一次才退出，防止误退
  onBackPress(): boolean {
    try {
      if (this.controller.accessBackward()) {
        this.controller.backward();
        return true;
      }
    } catch (_err) {
      // ignore
    }

    const now: number = Date.now();
    if (now - this.lastBackTime < 2000) {
      return false; // 允许退出 App
    }
    this.lastBackTime = now;
    try {
      this.getUIContext().getPromptAction().showToast({
        message: '再滑一次退出小家时光',
        duration: 1600,
      });
    } catch (_err) {
      // ignore
    }
    return true;
  }

  // 拉起鸿蒙原生相机（同时支持拍照与录视频，无需敏感权限）
  private async openNativeCamera(result: FileSelectorResult): Promise<void> {
    try {
      const context = this.getUIContext().getHostContext() as common.Context;
      const pickerProfile: cameraPicker.PickerProfile = {
        cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK,
      };
      const pickerResult: cameraPicker.PickerResult = await cameraPicker.pick(
        context,
        [cameraPicker.PickerMediaType.PHOTO, cameraPicker.PickerMediaType.VIDEO],
        pickerProfile
      );
      if (pickerResult.resultCode === 0 && pickerResult.resultUri) {
        result.handleFileList([pickerResult.resultUri]);
      } else {
        result.handleFileList([]);
      }
    } catch (err) {
      const error = err as BusinessError;
      console.error(`CameraPicker error: ${error.code} ${error.message}`);
      result.handleFileList([]);
    }
  }

  // 拉起鸿蒙原生相册（同时支持多选照片与视频，单次最多 20 项，无需敏感权限）
  private async openNativeGallery(result: FileSelectorResult, isMultiple: boolean): Promise<void> {
    try {
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_VIDEO_TYPE;
      options.maxSelectNumber = isMultiple ? 20 : 1;

      const photoPicker = new photoAccessHelper.PhotoViewPicker();
      const selectResult = await photoPicker.select(options);
      const uris: Array<string> = selectResult?.photoUris ?? [];
      result.handleFileList(uris);
    } catch (err) {
      const error = err as BusinessError;
      console.error(`PhotoViewPicker error: ${error.code} ${error.message}`);
      result.handleFileList([]);
    }
  }

  build() {
    Stack({ alignContent: Alignment.Top }) {
      Web({ src: SERVER_URL, controller: this.controller })
        .width('100%')
        .height('100%')
        .backgroundColor('#FAF8F5')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(true)
        .imageAccess(true)
        .onlineImageAccess(true)
        .mixedMode(MixedMode.Compatible)
        .verticalScrollBarAccess(false)
        .onPageBegin(() => {
          this.isLoading = true;
          this.hasError = false;
        })
        .onProgressChange((event) => {
          if (event) {
            this.loadProgress = event.newProgress;
            if (event.newProgress >= 100) {
              this.isLoading = false;
            }
          }
        })
        .onPageEnd(() => {
          this.isLoading = false;
        })
        .onErrorReceive((event) => {
          if (event && event.request.isMainFrame()) {
            this.isLoading = false;
            this.hasError = true;
            this.errorMsg = event.error.getErrorInfo() || '网络连接失败，请检查网络后重试';
          }
        })
        .onShowFileSelector((event) => {
          if (!event) {
            return false;
          }
          const isCapture: boolean = event.fileSelector.isCapture();
          if (isCapture) {
            this.openNativeCamera(event.result);
          } else {
            const isMultiple: boolean =
              event.fileSelector.getMode() === FileSelectorMode.FileOpenMultipleMode;
            this.openNativeGallery(event.result, isMultiple);
          }
          return true;
        })
        .onConfirm((event) => {
          if (!event) {
            return false;
          }
          this.getUIContext().showAlertDialog({
            title: '确认操作',
            message: event.message,
            autoCancel: false,
            primaryButton: {
              value: '取消',
              fontColor: '#7C726A',
              action: () => {
                event.result.handleCancel();
              },
            },
            secondaryButton: {
              value: '确定',
              fontColor: '#D96B43',
              action: () => {
                event.result.handleConfirm();
              },
            },
            cancel: () => {
              event.result.handleCancel();
            },
          });
          return true;
        })
        .onAlert((event) => {
          if (!event) {
            return false;
          }
          this.getUIContext().showAlertDialog({
            title: '提示',
            message: event.message,
            confirm: {
              value: '知道了',
              fontColor: '#D96B43',
              action: () => {
                event.result.handleConfirm();
              },
            },
            cancel: () => {
              event.result.handleConfirm();
            },
          });
          return true;
        })

      // 顶部极细加载进度条
      if (this.isLoading && this.loadProgress > 0 && this.loadProgress < 100) {
        Progress({ value: this.loadProgress, total: 100, type: ProgressType.Linear })
          .width('100%')
          .height(2.5)
          .color('#D96B43')
          .backgroundColor('transparent')
      }

      // 断网或加载失败时的友好重试界面
      if (this.hasError) {
        Column({ space: 14 }) {
          Text('📷')
            .fontSize(48)
          Text('暂时无法连接到小家时光')
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor('#2C2623')
          Text(this.errorMsg)
            .fontSize(13)
            .fontColor('#7C726A')
            .textAlign(TextAlign.Center)
            .padding({ left: 32, right: 32 })
          Button('重新加载')
            .backgroundColor('#D96B43')
            .fontColor('#FFFFFF')
            .fontSize(15)
            .height(42)
            .padding({ left: 28, right: 28 })
            .borderRadius(21)
            .margin({ top: 8 })
            .onClick(() => {
              this.hasError = false;
              this.isLoading = true;
              this.controller.loadUrl(SERVER_URL);
            })
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor('#FAF8F5')
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FAF8F5')
  }
}
