package com.mtrip.appupdate

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AppUpdateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MtripAppUpdate")

    Constants {
      val context = requireNotNull(appContext.reactContext)
      val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
      mapOf("installedVersion" to version)
    }

    AsyncFunction("startImmediate") { resumeOnly: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val manager = AppUpdateManagerFactory.create(activity.applicationContext)
      manager.appUpdateInfo.addOnSuccessListener { info ->
        val available = info.updateAvailability()
        val inProgress = available == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
        val canStart = !resumeOnly && available == UpdateAvailability.UPDATE_AVAILABLE
        if (activity !== appContext.currentActivity || activity.isFinishing || activity.isDestroyed ||
          !(inProgress || canStart) || !info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
          promise.resolve(false)
          return@addOnSuccessListener
        }
        val options = AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build()
        // Cancellation returns to the JS gate, which still enforces the server minimum.
        val started = runCatching {
          manager.startUpdateFlowForResult(info, activity, options, 19010)
        }.getOrDefault(false)
        promise.resolve(started)
      }.addOnFailureListener {
        // Sideloads and devices without a supported Play Store use the configured store URL.
        promise.resolve(false)
      }
    }
  }
}
