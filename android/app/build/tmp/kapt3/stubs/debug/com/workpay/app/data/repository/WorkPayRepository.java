package com.workpay.app.data.repository;

import com.workpay.app.data.local.PreferencesManager;
import com.workpay.app.data.model.*;
import com.workpay.app.data.remote.ApiService;
import okhttp3.MultipartBody;
import javax.inject.Inject;
import javax.inject.Singleton;

@javax.inject.Singleton()
@kotlin.Metadata(mv = {1, 9, 0}, k = 1, xi = 48, d1 = {"\u0000h\n\u0002\u0018\u0002\n\u0002\u0010\u0000\n\u0000\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0000\n\u0002\u0010\u000e\n\u0002\b\u0003\n\u0002\u0018\u0002\n\u0002\b\u0006\n\u0002\u0018\u0002\n\u0002\b\u0005\n\u0002\u0010 \n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0003\n\u0002\u0018\u0002\n\u0000\n\u0002\u0010\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\b\u0002\b\u0007\u0018\u00002\u00020\u0001B\u0017\b\u0007\u0012\u0006\u0010\u0002\u001a\u00020\u0003\u0012\u0006\u0010\u0004\u001a\u00020\u0005\u00a2\u0006\u0002\u0010\u0006J$\u0010\u0007\u001a\b\u0012\u0004\u0012\u00020\t0\b2\u0006\u0010\n\u001a\u00020\u000b2\u0006\u0010\f\u001a\u00020\u000bH\u0086@\u00a2\u0006\u0002\u0010\rJ4\u0010\u000e\u001a\b\u0012\u0004\u0012\u00020\u000f0\b2\u0006\u0010\u0010\u001a\u00020\u000b2\u0006\u0010\u0011\u001a\u00020\u000b2\u0006\u0010\u0012\u001a\u00020\u000b2\u0006\u0010\u0013\u001a\u00020\u000bH\u0086@\u00a2\u0006\u0002\u0010\u0014J,\u0010\u0015\u001a\b\u0012\u0004\u0012\u00020\u00160\b2\u0006\u0010\u0017\u001a\u00020\u000b2\u0006\u0010\u0018\u001a\u00020\u000b2\u0006\u0010\u0019\u001a\u00020\u000bH\u0086@\u00a2\u0006\u0002\u0010\u001aJ\u001a\u0010\u001b\u001a\u000e\u0012\n\u0012\b\u0012\u0004\u0012\u00020\u001d0\u001c0\bH\u0086@\u00a2\u0006\u0002\u0010\u001eJ\u000e\u0010\u001f\u001a\n\u0012\u0006\u0012\u0004\u0018\u00010!0 J\u001a\u0010\"\u001a\u000e\u0012\n\u0012\b\u0012\u0004\u0012\u00020!0\u001c0\bH\u0086@\u00a2\u0006\u0002\u0010\u001eJ\u000e\u0010#\u001a\n\u0012\u0006\u0012\u0004\u0018\u00010\u000b0 J$\u0010$\u001a\b\u0012\u0004\u0012\u00020%0\b2\u0006\u0010\u0018\u001a\u00020\u000b2\u0006\u0010\u0019\u001a\u00020\u000bH\u0086@\u00a2\u0006\u0002\u0010\rJ\u000e\u0010&\u001a\u00020\'H\u0086@\u00a2\u0006\u0002\u0010\u001eJ\u001c\u0010(\u001a\b\u0012\u0004\u0012\u00020\t0\b2\u0006\u0010)\u001a\u00020*H\u0086@\u00a2\u0006\u0002\u0010+R\u000e\u0010\u0002\u001a\u00020\u0003X\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0004\u001a\u00020\u0005X\u0082\u0004\u00a2\u0006\u0002\n\u0000\u00a8\u0006,"}, d2 = {"Lcom/workpay/app/data/repository/WorkPayRepository;", "", "apiService", "Lcom/workpay/app/data/remote/ApiService;", "preferencesManager", "Lcom/workpay/app/data/local/PreferencesManager;", "(Lcom/workpay/app/data/remote/ApiService;Lcom/workpay/app/data/local/PreferencesManager;)V", "changePassword", "Lcom/workpay/app/data/repository/Result;", "Lcom/workpay/app/data/model/ApiResponse;", "oldPassword", "", "newPassword", "(Ljava/lang/String;Ljava/lang/String;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "createCompany", "Lcom/workpay/app/data/model/CreateCompanyResponse;", "companyName", "hrName", "hrEmail", "hrPassword", "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "createEmployee", "Lcom/workpay/app/data/model/CreateEmployeeResponse;", "name", "email", "password", "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "getCompanies", "", "Lcom/workpay/app/data/model/CompanyWithUsers;", "(Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "getCurrentUser", "Lkotlinx/coroutines/flow/Flow;", "Lcom/workpay/app/data/model/User;", "getEmployees", "getToken", "login", "Lcom/workpay/app/data/model/LoginResponse;", "logout", "", "uploadCompanyLogo", "logoPart", "Lokhttp3/MultipartBody$Part;", "(Lokhttp3/MultipartBody$Part;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "app_debug"})
public final class WorkPayRepository {
    @org.jetbrains.annotations.NotNull()
    private final com.workpay.app.data.remote.ApiService apiService = null;
    @org.jetbrains.annotations.NotNull()
    private final com.workpay.app.data.local.PreferencesManager preferencesManager = null;
    
    @javax.inject.Inject()
    public WorkPayRepository(@org.jetbrains.annotations.NotNull()
    com.workpay.app.data.remote.ApiService apiService, @org.jetbrains.annotations.NotNull()
    com.workpay.app.data.local.PreferencesManager preferencesManager) {
        super();
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object login(@org.jetbrains.annotations.NotNull()
    java.lang.String email, @org.jetbrains.annotations.NotNull()
    java.lang.String password, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<com.workpay.app.data.model.LoginResponse>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object changePassword(@org.jetbrains.annotations.NotNull()
    java.lang.String oldPassword, @org.jetbrains.annotations.NotNull()
    java.lang.String newPassword, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<com.workpay.app.data.model.ApiResponse>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object createCompany(@org.jetbrains.annotations.NotNull()
    java.lang.String companyName, @org.jetbrains.annotations.NotNull()
    java.lang.String hrName, @org.jetbrains.annotations.NotNull()
    java.lang.String hrEmail, @org.jetbrains.annotations.NotNull()
    java.lang.String hrPassword, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<com.workpay.app.data.model.CreateCompanyResponse>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object getCompanies(@org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<? extends java.util.List<com.workpay.app.data.model.CompanyWithUsers>>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object createEmployee(@org.jetbrains.annotations.NotNull()
    java.lang.String name, @org.jetbrains.annotations.NotNull()
    java.lang.String email, @org.jetbrains.annotations.NotNull()
    java.lang.String password, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<com.workpay.app.data.model.CreateEmployeeResponse>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object getEmployees(@org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<? extends java.util.List<com.workpay.app.data.model.User>>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object uploadCompanyLogo(@org.jetbrains.annotations.NotNull()
    okhttp3.MultipartBody.Part logoPart, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super com.workpay.app.data.repository.Result<com.workpay.app.data.model.ApiResponse>> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.Nullable()
    public final java.lang.Object logout(@org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super kotlin.Unit> $completion) {
        return null;
    }
    
    @org.jetbrains.annotations.NotNull()
    public final kotlinx.coroutines.flow.Flow<com.workpay.app.data.model.User> getCurrentUser() {
        return null;
    }
    
    @org.jetbrains.annotations.NotNull()
    public final kotlinx.coroutines.flow.Flow<java.lang.String> getToken() {
        return null;
    }
}