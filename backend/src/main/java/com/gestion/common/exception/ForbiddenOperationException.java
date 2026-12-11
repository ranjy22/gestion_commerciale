package com.gestion.common.exception;

import org.springframework.http.HttpStatus;

/** Opération refusée faute de permission métier (ex. remise sans autorisation). */
public class ForbiddenOperationException extends BusinessException {

    public ForbiddenOperationException(String message) {
        super(HttpStatus.FORBIDDEN, message);
    }
}
