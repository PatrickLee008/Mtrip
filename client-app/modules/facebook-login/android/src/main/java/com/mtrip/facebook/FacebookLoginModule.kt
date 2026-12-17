package com.mtrip.facebook

import androidx.activity.ComponentActivity
import com.facebook.CallbackManager
import com.facebook.FacebookCallback
import com.facebook.FacebookException
import com.facebook.FacebookSdk
import com.facebook.login.LoginManager
import com.facebook.login.LoginResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FacebookLoginModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("MtripFacebookLogin")

    AsyncFunction("login") { appId: String, clientToken: String, promise: Promise ->
      val activity = appContext.currentActivity as? ComponentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed || pending != null) {
        promise.reject("FB_UNAVAILABLE", "Facebook login unavailable", null)
        return@AsyncFunction
      }
      pending = promise
      try {
        if (!FacebookSdk.isInitialized()) {
          FacebookSdk.setApplicationId(appId)
          FacebookSdk.setClientToken(clientToken)
          @Suppress("DEPRECATION")
          FacebookSdk.sdkInitialize(activity.applicationContext)
          FacebookSdk.fullyInitialize()
        }
        check(FacebookSdk.getApplicationId() == appId)
        val manager = LoginManager.getInstance()
        val callbacks = CallbackManager.Factory.create()
        manager.registerCallback(callbacks, object : FacebookCallback<LoginResult> {
          override fun onSuccess(result: LoginResult) {
            // Only the Mtrip session should survive a completed login.
            manager.logOut()
            if (pending === promise) {
              pending = null
              promise.resolve(result.accessToken.token)
            }
          }

          override fun onCancel() {
            if (pending === promise) {
              pending = null
              promise.resolve(null)
            }
          }

          override fun onError(error: FacebookException) = fail(promise)
        })
        manager.logIn(activity, callbacks, listOf("public_profile"))
      } catch (_: Exception) {
        fail(promise)
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityDestroys { pending?.let { fail(it) } }
  }

  private fun fail(promise: Promise) {
    if (pending !== promise) return
    pending = null
    promise.reject("FB_LOGIN_FAILED", "Facebook authorization failed", null)
  }
}
