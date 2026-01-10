package com.workpay.app.ui.admin;

import com.workpay.app.data.repository.WorkPayRepository;
import dagger.internal.DaggerGenerated;
import dagger.internal.Factory;
import dagger.internal.QualifierMetadata;
import dagger.internal.ScopeMetadata;
import javax.annotation.processing.Generated;
import javax.inject.Provider;

@ScopeMetadata
@QualifierMetadata
@DaggerGenerated
@Generated(
    value = "dagger.internal.codegen.ComponentProcessor",
    comments = "https://dagger.dev"
)
@SuppressWarnings({
    "unchecked",
    "rawtypes",
    "KotlinInternal",
    "KotlinInternalInJava"
})
public final class AdminViewModel_Factory implements Factory<AdminViewModel> {
  private final Provider<WorkPayRepository> repositoryProvider;

  public AdminViewModel_Factory(Provider<WorkPayRepository> repositoryProvider) {
    this.repositoryProvider = repositoryProvider;
  }

  @Override
  public AdminViewModel get() {
    return newInstance(repositoryProvider.get());
  }

  public static AdminViewModel_Factory create(Provider<WorkPayRepository> repositoryProvider) {
    return new AdminViewModel_Factory(repositoryProvider);
  }

  public static AdminViewModel newInstance(WorkPayRepository repository) {
    return new AdminViewModel(repository);
  }
}
