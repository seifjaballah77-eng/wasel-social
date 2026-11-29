package app.seifmessages

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView
    private lateinit var callStatus: TextView
    private lateinit var connectionStatus: TextView
    private lateinit var bluetoothButton: Button
    private lateinit var callButton: Button
    private lateinit var acceptButton: Button
    private lateinit var declineButton: Button
    private lateinit var hangupButton: Button
    private lateinit var pairedList: LinearLayout
    private lateinit var messagesBox: LinearLayout
    private lateinit var messageInput: EditText
    private lateinit var sendButton: Button
    private lateinit var nearby: OfflineNearbyManager
    private var nearbyRunning = false

    private val enableBluetoothLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == RESULT_OK && hasBluetoothPermissions()) startNearby()
        else status.text = "لم يتم تشغيل Bluetooth. فعّله ثم حاول مجددًا."
    }
    private val permissionsLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
        if (results.values.all { it } && hasBluetoothPermissions()) startNearby()
        else status.text = "اسمح بإذن الأجهزة القريبة والميكروفون لاستخدام الاتصال والمكالمات."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(7, 17, 31)
        window.navigationBarColor = Color.rgb(7, 17, 31)
        nearby = OfflineNearbyManager(this,
            { message -> runOnUiThread { status.text = message } },
            { message -> runOnUiThread {
                status.text = message
                acceptButton.visibility = View.VISIBLE
                declineButton.visibility = View.VISIBLE
            } },
            { message -> runOnUiThread {
                callStatus.text = "حالة المكالمة: $message"
                hangupButton.isEnabled = message.contains("نشطة")
            } },
            { message -> runOnUiThread { addMessage("الطرف الآخر", message) } },
            { isConnected, peer -> runOnUiThread {
                connectionStatus.text = if (isConnected) "متصل مباشرة · $peer" else "غير متصل"
                connectionStatus.setTextColor(if (isConnected) Color.rgb(71, 220, 166) else Color.rgb(174, 190, 210))
                callButton.isEnabled = isConnected
                sendButton.isEnabled = isConnected
                messageInput.isEnabled = isConnected
                if (!isConnected) {
                    acceptButton.visibility = View.GONE
                    declineButton.visibility = View.GONE
                    hangupButton.isEnabled = false
                }
            } }
        )
        buildScreen()
    }

    private fun buildScreen() {
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(20), dp(18), dp(28))
            setBackgroundColor(Color.rgb(7, 17, 31))
        }
        scroll.addView(root)
        setContentView(scroll)

        val brand = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        val mark = TextView(this).apply {
            text = "S"; textSize = 25f; typeface = Typeface.DEFAULT_BOLD; gravity = android.view.Gravity.CENTER
            setTextColor(Color.WHITE); background = rounded(Color.rgb(0, 168, 132), 16)
            layoutParams = LinearLayout.LayoutParams(dp(52), dp(52))
        }
        val brandText = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
        brandText.addView(text("Seif Messages", 23f, Color.WHITE, true))
        brandText.addView(text("مراسلة خاصة · إنترنت واتصال مباشر", 12f, Color.rgb(157, 177, 199)))
        brand.addView(mark); brand.addView(brandText)
        root.addView(brand)
        root.addView(space(18))
        root.addView(text("اختر طريقة الاتصال", 19f, Color.WHITE, true))
        root.addView(text("استخدم الإنترنت للمراسلة من أي مكان، أو Bluetooth للاتصال بهاتف قريب دون إنترنت.", 13f, Color.rgb(169, 188, 209)))
        root.addView(space(14))

        val internetCard = card()
        internetCard.addView(text("المراسلة عبر الإنترنت", 17f, Color.WHITE, true))
        internetCard.addView(text("للمحادثات مع الأصدقاء في أي مدينة أو بلد. يتطلب اتصالًا بالإنترنت.", 13f, Color.rgb(169, 188, 209)))
        val onlineButton = actionButton("فتح المحادثات", Color.rgb(0, 168, 132))
        onlineButton.setOnClickListener { startActivity(Intent(this, WebChatActivity::class.java)) }
        internetCard.addView(space(8)); internetCard.addView(onlineButton)
        root.addView(internetCard)
        root.addView(space(14))

        val offlineCard = card()
        offlineCard.addView(text("اتصال مباشر عبر Bluetooth", 18f, Color.WHITE, true))
        offlineCard.addView(text("رسائل نصية ومكالمات صوتية بين هاتفين Android قريبين. لا يحتاج هذا الاتصال إلى إنترنت.", 13f, Color.rgb(169, 188, 209)))
        connectionStatus = text("غير متصل", 14f, Color.rgb(174, 190, 210), true)
        offlineCard.addView(space(8)); offlineCard.addView(connectionStatus)
        status = text("الخطوة 1: اقترن بالهاتف الآخر من إعدادات Bluetooth على الهاتفين.", 13f, Color.rgb(115, 210, 190))
        offlineCard.addView(space(6)); offlineCard.addView(status)
        bluetoothButton = actionButton("تشغيل استقبال Bluetooth", Color.rgb(31, 111, 190))
        bluetoothButton.setOnClickListener {
            if (nearbyRunning) {
                nearby.stop(); nearbyRunning = false
                bluetoothButton.text = "تشغيل استقبال Bluetooth"
                pairedList.removeAllViews()
                connectionStatus.text = "غير متصل"
            } else if (hasBluetoothPermissions()) startNearby() else requestBluetoothPermissions()
        }
        offlineCard.addView(space(10)); offlineCard.addView(bluetoothButton)
        val pairButton = actionButton("إقران الهاتف الآخر من إعدادات Android", Color.rgb(32, 49, 70))
        pairButton.setOnClickListener { startActivity(Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS)) }
        offlineCard.addView(space(8)); offlineCard.addView(pairButton)
        val refreshButton = actionButton("تحديث قائمة الأجهزة المقترنة", Color.rgb(32, 49, 70))
        refreshButton.setOnClickListener { showPairedDevices() }
        offlineCard.addView(space(8)); offlineCard.addView(refreshButton)
        offlineCard.addView(space(8))
        offlineCard.addView(text("الخطوة 2: شغّل استقبال Bluetooth على الهاتفين. الخطوة 3: من هاتف واحد اختر اسم الهاتف الآخر أدناه.", 12f, Color.rgb(169, 188, 209)))
        pairedList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        offlineCard.addView(pairedList)
        root.addView(offlineCard)
        root.addView(space(14))

        val communicationCard = card()
        communicationCard.addView(text("المحادثة المباشرة", 17f, Color.WHITE, true))
        communicationCard.addView(text("تظهر أدوات الرسائل والمكالمة بعد نجاح الاتصال بين الهاتفين.", 12f, Color.rgb(169, 188, 209)))
        callButton = actionButton("بدء مكالمة صوتية", Color.rgb(0, 168, 132)).apply {
            isEnabled = false
            setOnClickListener { nearby.startAudioCall() }
        }
        communicationCard.addView(space(8)); communicationCard.addView(callButton)
        acceptButton = actionButton("قبول المكالمة", Color.rgb(0, 130, 100)).apply {
            visibility = View.GONE
            setOnClickListener { nearby.acceptIncomingCall(); visibility = View.GONE; declineButton.visibility = View.GONE; hangupButton.isEnabled = true }
        }
        declineButton = actionButton("رفض المكالمة", Color.rgb(133, 48, 58)).apply {
            visibility = View.GONE
            setOnClickListener { nearby.declineIncomingCall(); visibility = View.GONE; acceptButton.visibility = View.GONE }
        }
        hangupButton = actionButton("إنهاء المكالمة", Color.rgb(133, 48, 58)).apply {
            isEnabled = false
            setOnClickListener { nearby.endAudioCall(); isEnabled = false }
        }
        communicationCard.addView(acceptButton); communicationCard.addView(declineButton); communicationCard.addView(hangupButton)
        callStatus = text("لا توجد مكالمة", 12f, Color.rgb(169, 188, 209))
        communicationCard.addView(space(6)); communicationCard.addView(callStatus)
        val divider = View(this).apply { setBackgroundColor(Color.rgb(43, 62, 83)); layoutParams = LinearLayout.LayoutParams(-1, dp(1)).apply { topMargin = dp(10); bottomMargin = dp(10) } }
        communicationCard.addView(divider)
        messagesBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(8), dp(8), dp(8), dp(8)) }
        communicationCard.addView(messagesBox)
        messageInput = EditText(this).apply {
            hint = "اكتب رسالة عبر Bluetooth…"; isEnabled = false; minLines = 1; maxLines = 4
            setTextColor(Color.WHITE); setHintTextColor(Color.rgb(119, 139, 160))
            background = rounded(Color.rgb(7, 17, 31), 14)
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        communicationCard.addView(messageInput)
        sendButton = actionButton("إرسال الرسالة", Color.rgb(0, 168, 132)).apply {
            isEnabled = false
            setOnClickListener {
                val value = messageInput.text.toString().trim()
                if (value.isNotEmpty() && nearby.sendMessage(value)) { addMessage("أنت", value); messageInput.text.clear() }
                else if (value.isNotEmpty()) status.text = "تعذر الإرسال. تحقق من اتصال Bluetooth."
            }
        }
        communicationCard.addView(space(8)); communicationCard.addView(sendButton)
        root.addView(communicationCard)
        root.addView(space(12))
        root.addView(text("ملاحظة: Bluetooth هنا للاتصال بين هاتفين. زر سماعة Bluetooth داخل المحادثة عبر الإنترنت يغيّر مخرج الصوت فقط.", 11f, Color.rgb(129, 151, 174)))
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = rounded(Color.rgb(16, 31, 49), 20, Color.rgb(38, 59, 81))
        layoutParams = LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setPadding(0, dp(3), 0, dp(3))
    }

    private fun actionButton(label: String, color: Int) = Button(this).apply {
        text = label; isAllCaps = false; textSize = 14f; setTextColor(Color.WHITE)
        background = rounded(color, 13)
        minHeight = dp(48)
        layoutParams = LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(4) }
    }

    private fun rounded(color: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(1), stroke)
    }

    private fun space(height: Int) = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(height)) }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun addMessage(sender: String, value: String) {
        val line = text("$sender: $value", 14f, if (sender == "أنت") Color.rgb(119, 235, 194) else Color.WHITE)
        line.setPadding(dp(10), dp(8), dp(10), dp(8))
        line.background = rounded(if (sender == "أنت") Color.rgb(19, 66, 59) else Color.rgb(31, 48, 67), 12)
        val params = LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) }
        messagesBox.addView(line, params)
    }

    private fun showPairedDevices() {
        pairedList.removeAllViews()
        val devices = nearby.pairedDevices()
        if (devices.isEmpty()) {
            pairedList.addView(text("لا توجد أجهزة مقترنة بعد. افتح إعدادات Bluetooth واقرن الهاتفين أولًا.", 12f, Color.rgb(246, 192, 112)))
            return
        }
        devices.forEach { (name, address) ->
            val button = actionButton("اتصال بـ $name", Color.rgb(35, 78, 112))
            button.setOnClickListener {
                if (!nearbyRunning) {
                    status.text = "شغّل استقبال Bluetooth أولًا، ثم أعد اختيار الجهاز."
                    return@setOnClickListener
                }
                nearby.connect(address)
            }
            pairedList.addView(button)
        }
    }

    private fun startNearby() {
        val adapter = BluetoothAdapter.getDefaultAdapter()
        if (adapter == null) { status.text = "هذا الهاتف لا يدعم Bluetooth."; return }
        if (!adapter.isEnabled) {
            try { enableBluetoothLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) }
            catch (_: Exception) { status.text = "شغّل Bluetooth من إعدادات الهاتف." }
            return
        }
        nearbyRunning = true
        bluetoothButton.text = "إيقاف استقبال Bluetooth"
        status.text = "استقبال Bluetooth يعمل. اختر الهاتف المقترن من القائمة."
        nearby.start()
        showPairedDevices()
    }

    private fun requiredPermissions(): Array<String> {
        val permissions = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= 31) permissions += Manifest.permission.BLUETOOTH_CONNECT
        permissions += Manifest.permission.RECORD_AUDIO
        return permissions.toTypedArray()
    }
    private fun hasBluetoothPermissions() = requiredPermissions().all {
        ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
    }
    private fun requestBluetoothPermissions() = permissionsLauncher.launch(requiredPermissions())

    override fun onResume() {
        super.onResume()
        if (::pairedList.isInitialized && nearbyRunning) showPairedDevices()
    }

    override fun onDestroy() {
        if (::nearby.isInitialized) nearby.stop()
        super.onDestroy()
    }
}
