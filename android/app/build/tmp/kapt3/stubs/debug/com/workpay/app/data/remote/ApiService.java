package com.workpay.app.data.remote;

import com.workpay.app.data.model.*;
import okhttp3.MultipartBody;
import retrofit2.Response;
import retrofit2.http.*;

@kotlin.Metadata(mv = {1, 9, 0}, k = 1, xi = 48, d1 = {"\u0000\\\n\u0002\u0018\u0002\n\u0002\u0010\u0000\n\u0000\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0000\n\u0002\u0010\u000e\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0003\n\u0002\u0018\u0002\n\u0002\b\u0002\bf\u0018\u00002\u00020\u0001J(\u0010\u0002\u001a\b\u0012\u0004\u0012\u00020\u00040\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u00062\b\b\u0001\u0010\u0007\u001a\u00020\bH\u00a7@\u00a2\u0006\u0002\u0010\tJ(\u0010\n\u001a\b\u0012\u0004\u0012\u00020\u000b0\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u00062\b\b\u0001\u0010\u0007\u001a\u00020\fH\u00a7@\u00a2\u0006\u0002\u0010\rJ(\u0010\u000e\u001a\b\u0012\u0004\u0012\u00020\u000f0\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u00062\b\b\u0001\u0010\u0007\u001a\u00020\u0010H\u00a7@\u00a2\u0006\u0002\u0010\u0011J\u001e\u0010\u0012\u001a\b\u0012\u0004\u0012\u00020\u00130\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u0006H\u00a7@\u00a2\u0006\u0002\u0010\u0014J\u001e\u0010\u0015\u001a\b\u0012\u0004\u0012\u00020\u00160\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u0006H\u00a7@\u00a2\u0006\u0002\u0010\u0014J\u001e\u0010\u0017\u001a\b\u0012\u0004\u0012\u00020\u00180\u00032\b\b\u0001\u0010\u0007\u001a\u00020\u0019H\u00a7@\u00a2\u0006\u0002\u0010\u001aJ(\u0010\u001b\u001a\b\u0012\u0004\u0012\u00020\u00040\u00032\b\b\u0001\u0010\u0005\u001a\u00020\u00062\b\b\u0001\u0010\u001c\u001a\u00020\u001dH\u00a7@\u00a2\u0006\u0002\u0010\u001e\u00a8\u0006\u001f"}, d2 = {"Lcom/workpay/app/data/remote/ApiService;", "", "changePassword", "Lretrofit2/Response;", "Lcom/workpay/app/data/model/ApiResponse;", "token", "", "request", "Lcom/workpay/app/data/model/ChangePasswordRequest;", "(Ljava/lang/String;Lcom/workpay/app/data/model/ChangePasswordRequest;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "createCompany", "Lcom/workpay/app/data/model/CreateCompanyResponse;", "Lcom/workpay/app/data/model/CreateCompanyRequest;", "(Ljava/lang/String;Lcom/workpay/app/data/model/CreateCompanyRequest;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "createEmployee", "Lcom/workpay/app/data/model/CreateEmployeeResponse;", "Lcom/workpay/app/data/model/CreateEmployeeRequest;", "(Ljava/lang/String;Lcom/workpay/app/data/model/CreateEmployeeRequest;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "getCompanies", "Lcom/workpay/app/data/model/CompaniesResponse;", "(Ljava/lang/String;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "getEmployees", "Lcom/workpay/app/data/model/EmployeesResponse;", "login", "Lcom/workpay/app/data/model/LoginResponse;", "Lcom/workpay/app/data/model/LoginRequest;", "(Lcom/workpay/app/data/model/LoginRequest;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "uploadCompanyLogo", "logo", "Lokhttp3/MultipartBody$Part;", "(Ljava/lang/String;Lokhttp3/MultipartBody$Part;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "app_debug"})
public abstract interface ApiService {
    
    @retrofit2.http.POST(value = "auth/login")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object login(@retrofit2.http.Body()
    @org.jetbrains.annotations.NotNull()
    com.workpay.app.data.model.LoginRequest request, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.LoginResponse>> $completion);
    
    @retrofit2.http.POST(value = "auth/change-password")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object changePassword(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @retrofit2.http.Body()
    @org.jetbrains.annotations.NotNull()
    com.workpay.app.data.model.ChangePasswordRequest request, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.ApiResponse>> $completion);
    
    @retrofit2.http.POST(value = "admin/companies")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object createCompany(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @retrofit2.http.Body()
    @org.jetbrains.annotations.NotNull()
    com.workpay.app.data.model.CreateCompanyRequest request, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.CreateCompanyResponse>> $completion);
    
    @retrofit2.http.GET(value = "admin/companies")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object getCompanies(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.CompaniesResponse>> $completion);
    
    @retrofit2.http.POST(value = "hr/employees")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object createEmployee(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @retrofit2.http.Body()
    @org.jetbrains.annotations.NotNull()
    com.workpay.app.data.model.CreateEmployeeRequest request, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.CreateEmployeeResponse>> $completion);
    
    @retrofit2.http.GET(value = "hr/employees")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object getEmployees(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.EmployeesResponse>> $completion);
    
    @retrofit2.http.Multipart()
    @retrofit2.http.POST(value = "hr/company/logo")
    @org.jetbrains.annotations.Nullable()
    public abstract java.lang.Object uploadCompanyLogo(@retrofit2.http.Header(value = "Authorization")
    @org.jetbrains.annotations.NotNull()
    java.lang.String token, @retrofit2.http.Part()
    @org.jetbrains.annotations.NotNull()
    okhttp3.MultipartBody.Part logo, @org.jetbrains.annotations.NotNull()
    kotlin.coroutines.Continuation<? super retrofit2.Response<com.workpay.app.data.model.ApiResponse>> $completion);
}