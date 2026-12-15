package expo.modules.incomingcall

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

// Call pushes are data-only so Android hands them to the app instead of drawing a plain
// banner: this rings natively without waiting for JavaScript to start. Every other
// message, and token refreshes, go through Expo exactly as before.
class CallMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    val callId = data["callId"]?.takeIf { it.isNotBlank() }
    when (data["type"]) {
      "call" -> if (callId != null && isFresh(remoteMessage)) {
        val caller = data["caller"]?.trim()?.take(80)?.ifBlank { null } ?: "Website visitor"
        IncomingCallNotifier.show(this, callId, caller)
      }
      "call-ended" -> if (callId != null) IncomingCallNotifier.cancel(this, callId)
      else -> super.onMessageReceived(remoteMessage)
    }
  }

  // A push delayed past the ring window would ring for a call the visitor already gave up on.
  private fun isFresh(message: RemoteMessage): Boolean =
    message.sentTime == 0L || System.currentTimeMillis() - message.sentTime < IncomingCallNotifier.RING_MS
}
