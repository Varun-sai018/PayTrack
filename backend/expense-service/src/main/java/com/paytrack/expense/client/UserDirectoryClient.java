package com.paytrack.expense.client;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

public interface UserDirectoryClient {

    UserSummary lookupByUpi(String upiId);

    UserSummary lookupByUserId(String userId);

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    class UserSummary {
        private String userId;
        private String upiId;
        private String maskedName;
        private String fullName;
        private String accountStatus;
        private String kycStatus;

        public String displayName() {
            return maskedName != null && !maskedName.isBlank()
                    ? maskedName
                    : (fullName != null && !fullName.isBlank() ? fullName : upiId);
        }
    }
}
