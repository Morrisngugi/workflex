# Add project specific ProGuard rules here.
-keepattributes Signature
-keepattributes *Annotation*
-keepattributes SourceFile,LineNumberTable
-keep class com.workflex.app.data.model.** { *; }
-keep class com.workflex.app.data.remote.** { *; }

# Retrofit
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keepattributes Exceptions
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}
# Keep ApiService interface and its methods with generic signatures
-keep interface com.workflex.app.data.remote.ApiService { *; }
-keepclassmembers interface com.workflex.app.data.remote.ApiService {
    <methods>;
}
-dontwarn org.codehaus.mojo.animal_sniffer.*
-dontwarn javax.annotation.**
-dontwarn kotlin.Unit
-dontwarn retrofit2.KotlinExtensions
-dontwarn retrofit2.KotlinExtensions$*
# Retrofit does reflection on generic parameters
-keepattributes Signature
-keep class retrofit2.** { *; }
-keepclasseswithmembers class * {
    @retrofit2.http.* <methods>;
}

# Gson
-keepattributes Signature
-keepattributes *Annotation*
-keepattributes EnclosingMethod
-keepattributes InnerClasses
-dontwarn sun.misc.**
-keep class com.google.gson.** { *; }
-keep class * extends com.google.gson.TypeAdapter
-keep class * implements com.google.gson.TypeAdapterFactory
-keep class * implements com.google.gson.JsonSerializer
-keep class * implements com.google.gson.JsonDeserializer
-keep class com.google.gson.reflect.TypeToken { *; }
-keep class * extends com.google.gson.reflect.TypeToken
-keepclassmembers,allowobfuscation class * {
  @com.google.gson.annotations.SerializedName <fields>;
}

# Keep generic signature of classes used with Gson
-keep class com.workflex.app.data.model.** { *; }
-keepclassmembers class com.workflex.app.data.model.** { *; }

# Prevent proguard from stripping interface information from TypeAdapter
-keep class * implements com.google.gson.TypeAdapter {
    <init>(...);
    <fields>;
}
-keep class * implements com.google.gson.TypeAdapterFactory {
    <init>(...);
    <fields>;
}
-keep class * implements com.google.gson.JsonSerializer {
    <init>(...);
    <fields>;
}
-keep class * implements com.google.gson.JsonDeserializer {
    <init>(...);
    <fields>;
}

# Keep generic type information
-keepattributes Signature
-keep class kotlin.Metadata { *; }

# Platform calls Class.newInstance()
-keepclassmembers class * {
    <init>(...);
}

# For using Gson @Expose annotation
-keepclassmembers class * {
 @com.google.gson.annotations.Expose <fields>;
}

# Application classes that will be serialized/deserialized
-keep class com.google.gson.examples.android.model.** { <fields>; }
-keep class com.google.gson.stream.** { *; }

# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class okhttp3.** { *; }
-keep interface okhttp3.** { *; }

# Hilt
-dontwarn com.google.errorprone.annotations.**
-keep class dagger.** { *; }
-keep class javax.inject.** { *; }
-keep class * extends dagger.hilt.android.internal.managers.ViewComponentManager$FragmentContextWrapper { *; }

# Kotlin Coroutines
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-keepclassmembers class kotlinx.coroutines.** {
    volatile <fields>;
}

# Jetpack Compose
-keep class androidx.compose.runtime.** { *; }
-keep class androidx.compose.ui.** { *; }
-dontwarn androidx.compose.**

# Keep data classes used with serialization
-keepclassmembers class * {
    @kotlinx.serialization.Serializable *;
}

# Prevent crash on Samsung devices
-keep class androidx.lifecycle.** { *; }
-keep class androidx.navigation.** { *; }

# Keep custom exceptions
-keep public class * extends java.lang.Exception
