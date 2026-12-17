package com.mtrip.passwordmask

import android.text.method.PasswordTransformationMethod
import android.widget.EditText
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Keep Android's password transformation, skipping only its temporary last-character reveal.
private class ImmediateMask : PasswordTransformationMethod() {
  override fun onTextChanged(s: CharSequence, start: Int, before: Int, count: Int) = Unit
}

class PasswordMaskModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MtripPasswordMask")

    AsyncFunction("applyMask") { tag: Int ->
      val input = appContext.findView<EditText>(tag) ?: return@AsyncFunction
      // A queued call can arrive after the eye button has made the field visible.
      val current = input.transformationMethod
      if (current !is PasswordTransformationMethod || current is ImmediateMask) return@AsyncFunction
      val start = input.selectionStart
      val end = input.selectionEnd
      input.transformationMethod = ImmediateMask()
      if (start >= 0 && end >= 0) input.setSelection(start, end)
    }.runOnQueue(Queues.MAIN)
  }
}
