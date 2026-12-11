package com.gestion.common.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

/** Violation d'une règle métier : renvoyée au client avec un message lisible. */
@Getter
public class BusinessException extends RuntimeException {

    private final HttpStatus status;

    public BusinessException(String message) {
        this(HttpStatus.BAD_REQUEST, message);
    }

    public BusinessException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }
}
