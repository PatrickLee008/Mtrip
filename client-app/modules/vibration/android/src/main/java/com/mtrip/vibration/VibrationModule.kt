package com.mtrip.vibration

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VibrationModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private val preferences get() = context.getSharedPreferences("mtrip_vibration", Context.MODE_PRIVATE)
  private val amplitudes = mapOf("light" to 64, "medium" to 150, "strong" to 255)

  @Suppress("DEPRECATION")
  private fun vibrator(): Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
    context.getSystemService(VibratorManager::class.java).defaultVibrator
  } else {
    context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
  }

  override fun definition() = ModuleDefinition {
    Name("MtripVibration")

    Function("capability") {
      val motor = vibrator()
      when {
        !motor.hasVibrator() -> "none"
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && motor.hasAmplitudeControl() -> "adjustable"
        else -> "fixed"
      }
    }

    Function("strength") { preferences.getString("strength", "medium") }
    Function("setStrength") { strength: String ->
      require(amplitudes.containsKey(strength))
      preferences.edit().putString("strength", strength).apply()
    }

    Function("test") {
      val motor = vibrator()
      if (motor.hasVibrator()) {
        // This button plays a deliberate vibration sample. Android treats an
        // unspecified short pulse as touch feedback, which has its own switch.
        val media = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val amplitude = if (motor.hasAmplitudeControl()) {
            amplitudes[preferences.getString("strength", "medium")] ?: 150
          } else VibrationEffect.DEFAULT_AMPLITUDE
          val effect = VibrationEffect.createOneShot(300L, amplitude)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA))
          } else {
            @Suppress("DEPRECATION")
            motor.vibrate(effect, media)
          }
        } else {
          @Suppress("DEPRECATION")
          motor.vibrate(300L, media)
        }
      }
    }
  }
}
